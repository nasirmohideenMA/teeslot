// Light usage counting for the owner's usage report (db/030_usage.sql). Runs in the Worker (worker.ts), around
// every request, without touching the database on the request itself: counts are kept in memory and written in
// one batch about 10 s later, while the Worker waits for nothing (no CPU is used while it waits).
// Only signed-in people are counted. Plain module: no "@/" imports, so worker.ts can bundle it.
import { jwtVerify } from "jose";
import postgres from "postgres";

export const AREAS = ["home", "booking", "play", "competitions", "bill", "club", "me", "manage", "desk", "other"] as const;
export type Area = (typeof AREAS)[number];

const BY_SEGMENT: Record<string, Area> = {
  "": "home",
  book: "booking", "tee-times": "booking", bookings: "booking", slot: "booking", checkin: "booking",
  play: "play", scores: "play", golf: "play", course: "play", bag: "play", players: "play",
  competitions: "competitions", tv: "competitions", leagues: "competitions",
  billing: "bill", invoices: "bill", account: "bill",
  club: "club", events: "club", games: "club", groups: "club", directory: "club", weather: "club", sponsor: "club",
  me: "me", profile: "me", privacy: "me",
  manage: "manage", admin: "manage",
  staff: "desk",
};

/** Which part of the app a path belongs to, or null for things not worth counting (files, timers, background checks). */
export function areaOf(path: string): Area | null {
  if (path.startsWith("/_next/") || /\.[a-z0-9]{2,12}$/i.test(path)) return null; // scripts, images, icons, manifest
  const parts = path.split("/").filter(Boolean);
  if (parts[0] === "api") return parts[1] === "play" ? "play" : null; // version checks, cron, error reports: not use
  if (!parts.length) return null; // the club picker
  const seg = parts[1] ?? "";
  if (seg === "login" || seg === "apply") return null;
  return BY_SEGMENT[seg] ?? "other";
}

/** The date in India (all clubs are in India for now). */
export const indiaDay = (ms: number) => new Date(ms + 5.5 * 3600_000).toISOString().slice(0, 10);

type Env = { DATABASE_URL?: string; SESSION_SECRET?: string } & Record<string, unknown>;
type Ctx = { waitUntil(p: Promise<unknown>): void };
type Count = { token: string; area: Area; day: string; requests: number; bytes: number; first: number; last: number };

const WAIT_MS = 10_000;
let counts = new Map<string, Count>();
let flushing = false;
const who = new Map<string, { memberId: string; clubId: string } | null>(); // token -> member, so each token is checked once

function cookie(req: Request): string | null {
  const c = req.headers.get("cookie");
  if (!c) return null;
  const m = c.match(/(?:^|;\s*)teeslot_session=([^;]+)/);
  return m ? m[1] : null;
}

/** Count this request (if a signed-in person made it) and return the response, its bytes counted as they go out. */
export function track(req: Request, res: Response, env: Env, ctx: Ctx): Response {
  if (!env.DATABASE_URL || !env.SESSION_SECRET) return res;
  const token = cookie(req);
  if (!token || token.length > 2000) return res;
  const area = areaOf(new URL(req.url).pathname);
  if (!area) return res;
  const now = Date.now();
  const day = indiaDay(now);
  const key = `${token}\t${area}\t${day}`;
  const add = (requests: number, bytes: number) => {
    const c = counts.get(key);
    if (c) {
      c.requests += requests;
      c.bytes += bytes;
      c.last = now;
    } else counts.set(key, { token, area, day, requests, bytes, first: now, last: now });
  };
  add(1, 0);
  if (!flushing) {
    flushing = true;
    ctx.waitUntil(new Promise((r) => setTimeout(r, WAIT_MS)).then(() => flush(env)).finally(() => (flushing = false)));
  }
  if (!res.body || res.status === 101) return res;
  const len = Number(res.headers.get("content-length"));
  if (len > 0) {
    add(0, len);
    return res;
  }
  // Streamed pages have no length: count the chunks as they pass (cheap, no copying).
  let n = 0;
  const counter = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, c) {
      n += chunk.byteLength;
      c.enqueue(chunk);
    },
    flush() {
      add(0, n);
    },
  });
  return new Response(res.body.pipeThrough(counter), res);
}

async function member(token: string, key: Uint8Array) {
  if (who.has(token)) return who.get(token)!;
  let m: { memberId: string; clubId: string } | null = null;
  try {
    const { payload } = await jwtVerify(token, key);
    if (payload.memberId && !payload.visitorId) m = { memberId: String(payload.memberId), clubId: String(payload.clubId) };
  } catch {
    // expired or not ours: not counted
  }
  if (who.size > 2000) who.clear();
  who.set(token, m);
  return m;
}

/** Write what was counted, in one statement. Never throws: usage counting must not break the app. */
export async function flush(env: Env) {
  const batch = counts;
  counts = new Map();
  if (!batch.size || !env.DATABASE_URL || !env.SESSION_SECRET) return;
  const key = new TextEncoder().encode(env.SESSION_SECRET);
  const rows = new Map<string, { member_id: string; club_id: string; day: string; area: string; requests: number; bytes: number; first_at: string; last_at: string }>();
  for (const c of batch.values()) {
    const m = await member(c.token, key);
    if (!m) continue;
    const k = `${m.memberId}\t${c.day}\t${c.area}`;
    const r = rows.get(k);
    if (r) {
      r.requests += c.requests;
      r.bytes += c.bytes;
      if (new Date(c.last).toISOString() > r.last_at) r.last_at = new Date(c.last).toISOString();
    } else
      rows.set(k, {
        member_id: m.memberId, club_id: m.clubId, day: c.day, area: c.area,
        requests: c.requests, bytes: c.bytes, first_at: new Date(c.first).toISOString(), last_at: new Date(c.last).toISOString(),
      });
  }
  if (!rows.size) return;
  const sql = postgres(env.DATABASE_URL, { max: 1, max_pipeline: 1, prepare: false, connect_timeout: 10, idle_timeout: 2, fetch_types: false });
  try {
    await writeUsage(sql, [...rows.values()]);
  } catch {
    // a lost batch only makes the report a little low
  } finally {
    await sql.end({ timeout: 2 }).catch(() => {});
  }
}

/** Add counts to the day's totals (one statement for the whole batch). Members that no longer exist are skipped. */
export async function writeUsage(sql: postgres.Sql, rows: object[]) {
  await sql`
    insert into usage_daily (member_id, club_id, day, area, requests, bytes, first_at, last_at)
    select r.member_id, r.club_id, r.day, r.area, r.requests, r.bytes, r.first_at, r.last_at
    from json_to_recordset(${JSON.stringify(rows)}::text::json)
      as r(member_id uuid, club_id uuid, day date, area text, requests int, bytes bigint, first_at timestamptz, last_at timestamptz)
    where exists (select 1 from members m where m.id = r.member_id and m.club_id = r.club_id)
    on conflict (member_id, day, area) do update set
      requests = usage_daily.requests + excluded.requests,
      bytes = usage_daily.bytes + excluded.bytes,
      last_at = greatest(usage_daily.last_at, excluded.last_at)`;
}
