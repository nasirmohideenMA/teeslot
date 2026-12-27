"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "./db";
import { requireMember } from "./data";
import { parseHoles } from "./handicap";
import { canConfirm, getRound } from "./scores";
import { can } from "./permissions";
import type { FormState } from "./actions";
import { matchGhinRows, parseGhinList, parseIndex, type Matched } from "./ghin-import";

/** Secretary adds or updates a set of tees (matched by name). */
export async function saveTeeSet(slug: string, _: FormState, form: FormData): Promise<FormState> {
  const { club } = await requireMember(slug, ["admin"]);
  const name = String(form.get("name") ?? "").trim();
  const rating = Number(form.get("rating"));
  const slope = Number(form.get("slope"));
  const par = parseHoles(String(form.get("par") ?? ""));
  const si = parseHoles(String(form.get("strokeIndex") ?? ""));
  const yardsText = String(form.get("yards") ?? "").trim();
  const yards = yardsText ? parseHoles(yardsText) : null;
  const lr = String(form.get("ladiesRating") ?? "").trim();
  const ls = String(form.get("ladiesSlope") ?? "").trim();
  const ladiesRating = lr ? Number(lr) : null;
  const ladiesSlope = ls ? Number(ls) : null;
  if (!name) return { error: "Give the tees a name, e.g. White." };
  if (!(rating >= 50 && rating <= 85)) return { error: "Course rating should be a number like 70.4." };
  if (!(Number.isInteger(slope) && slope >= 55 && slope <= 155)) return { error: "Slope is a whole number from 55 to 155 (113 is average)." };
  if (!par || par.some((p) => p < 3 || p > 6)) return { error: "Par needs 18 numbers, each 3, 4, 5 or 6." };
  if (!si || [...si].sort((a, b) => a - b).some((n, i) => n !== i + 1))
    return { error: "Stroke index needs the numbers 1 to 18, each used once." };
  if (yardsText && (!yards || yards.some((y) => y < 50 || y > 700))) return { error: "Yards need 18 numbers, one per hole, or leave the box empty." };
  if (ladiesRating != null && !(ladiesRating >= 50 && ladiesRating <= 85)) return { error: "Ladies' rating should be a number like 72.1." };
  if (ladiesSlope != null && !(Number.isInteger(ladiesSlope) && ladiesSlope >= 55 && ladiesSlope <= 155))
    return { error: "Ladies' slope is a whole number from 55 to 155." };
  await db()`
    insert into tee_sets (club_id, name, rating, slope, par, stroke_index, yards, ladies_rating, ladies_slope)
    values (${club.id}, ${name}, ${rating}, ${slope}, ${par}, ${si}, ${yards}, ${ladiesRating}, ${ladiesSlope})
    on conflict (club_id, name) do update set rating = excluded.rating, slope = excluded.slope,
      par = excluded.par, stroke_index = excluded.stroke_index, yards = excluded.yards,
      ladies_rating = excluded.ladies_rating, ladies_slope = excluded.ladies_slope, active = true`;
  revalidatePath(`/${slug}`, "layout");
  return { ok: `${name} tees saved.` };
}

export async function removeTeeSet(slug: string, id: string) {
  const { club } = await requireMember(slug, ["admin"]);
  await db()`update tee_sets set active = false where id = ${id} and club_id = ${club.id}`;
  revalidatePath(`/${slug}`, "layout");
}

/** A member enters their own score; a playing partner confirms it. */
export async function submitRound(slug: string, _: FormState, form: FormData): Promise<FormState> {
  const { club, member, now } = await requireMember(slug);
  const sql = db();
  const teeId = String(form.get("tee") ?? "");
  const holes = Number(form.get("holes")) === 9 ? 9 : 18;
  const startHole = holes === 9 && Number(form.get("start")) === 10 ? 10 : 1;
  const playedOn = String(form.get("date") ?? "");
  const markerId = String(form.get("marker") ?? "");
  const bookingId = String(form.get("booking") ?? "") || null;

  const [tee] = await sql`select id from tee_sets where id = ${teeId} and club_id = ${club.id} and active`;
  if (!tee) return { error: "Choose the tees you played." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(playedOn) || playedOn > now.date) return { error: "Choose the day you played (not a future day)." };
  const oldest = new Date(`${now.date}T00:00:00Z`);
  oldest.setUTCDate(oldest.getUTCDate() - 30);
  if (playedOn < oldest.toISOString().slice(0, 10)) return { error: "Scores can be entered up to 30 days after the round." };
  if (!markerId || markerId === member.id) return { error: "Choose the playing partner who will attest your score." };
  const [marker] = await sql`select id from members where id = ${markerId} and club_id = ${club.id} and active`;
  if (!marker) return { error: "Choose the playing partner who will attest your score." };

  const first = startHole === 10 ? 9 : 0;
  const scores: number[] = [];
  for (let i = 0; i < holes; i++) {
    const v = Number(form.get(`h${first + i + 1}`));
    if (!Number.isInteger(v) || v < 1 || v > 20) return { error: `Enter your strokes for hole ${first + i + 1}.` };
    scores.push(v);
  }
  // Putts are optional: kept only when every hole has them and none is more than the strokes.
  const putts: number[] = [];
  for (let i = 0; i < holes; i++) {
    const raw = form.get(`p${first + i + 1}`);
    const v = raw == null || raw === "" ? NaN : Number(raw);
    if (!Number.isInteger(v) || v < 0 || v > scores[i]) break;
    putts.push(v);
  }

  if (bookingId) {
    const [ok] = await sql`
      select 1 from bookings b where b.id = ${bookingId} and b.club_id = ${club.id}
        and exists (select 1 from booking_players p where p.booking_id = b.id and p.member_id = ${member.id})`;
    if (!ok) return { error: "That booking isn't yours." };
  }

  try {
    await sql`
      insert into rounds (club_id, member_id, tee_set_id, played_on, start_hole, holes, scores, putts, marker_id, booking_id, attested_at)
      values (${club.id}, ${member.id}, ${teeId}, ${playedOn}, ${startHole}, ${holes}, ${scores},
        ${putts.length === holes ? putts : null}, ${markerId}, ${bookingId}, now())`;
  } catch (e) {
    if ((e as { code?: string }).code === "23505") return { error: "You have already entered a score for this booking." };
    throw e;
  }
  revalidatePath(`/${slug}/scores`);
  revalidatePath(`/${slug}/golf`);
  redirect(`/${slug}/${form.get("from") === "play" ? "golf" : "scores"}?saved=1`);
}

/** A playing partner (the marker, or anyone else on the same group card) confirms or turns down a score. */
export async function confirmRound(slug: string, id: string, confirm: boolean) {
  const { club, member } = await requireMember(slug);
  const r = await getRound(club.id, id);
  if (!r || !(await canConfirm(r, member.id))) return;
  await db()`update rounds set status = ${confirm ? "confirmed" : "rejected"}, confirmed_at = now(), marker_id = ${member.id}
    where id = ${id} and status = 'pending'`;
  revalidatePath(`/${slug}`, "layout");
}

/** One tap on a finished group card: confirm every other member's round from it. */
export async function confirmGroupRounds(slug: string, groupId: string) {
  const { club, member } = await requireMember(slug, undefined, { play: true });
  if (!/^[0-9a-f-]{36}$/i.test(groupId)) return;
  await db()`
    update rounds r set status = 'confirmed', confirmed_at = now(), marker_id = ${member.id}
    where r.club_id = ${club.id} and r.play_group_id = ${groupId} and r.status = 'pending' and r.member_id <> ${member.id}
      and r.attested_at is not null
      and exists (select 1 from play_players p where p.group_id = ${groupId} and p.member_id = ${member.id})`;
  revalidatePath(`/${slug}`, "layout");
}

/** The player accepts their own score from a group card ("This is my score"), or says it's wrong: then the secretary checks it. */
export async function acceptRound(slug: string, id: string, ok: boolean) {
  const { club, member } = await requireMember(slug, undefined, { play: true });
  await db()`update rounds set ${ok ? db()`attested_at = now()` : db()`disputed_at = now()`}
    where id = ${id} and club_id = ${club.id} and member_id = ${member.id} and status = 'pending'
      and attested_at is null and disputed_at is null`;
  revalidatePath(`/${slug}`, "layout");
}

/** Secretary: the official GHIN index for a member, until the app is linked to GHIN. */
export async function saveOfficialIndex(slug: string, memberId: string, _: FormState, form: FormData): Promise<FormState> {
  const { club, member } = await requireMember(slug);
  if (!can(member, "scores")) return { error: "Only the secretary can change this." };
  const ghin = String(form.get("ghin") ?? "").trim().slice(0, 20);
  const raw = String(form.get("index") ?? "").trim();
  const plus = raw.startsWith("+");
  const n = raw === "" ? null : Number(plus ? raw.slice(1) : raw) * (plus ? -1 : 1);
  if (n != null && !(Number.isFinite(n) && n >= -10 && n <= 54)) return { error: "The index is a number from +10.0 to 54.0." };
  if (ghin && !/^\d{4,12}$/.test(ghin)) return { error: "The GHIN number is digits only." };
  await db()`update members set ghin_number = ${ghin || null}, official_index = ${n == null ? null : Math.round(n * 10) / 10},
    official_index_on = ${n == null ? null : db()`current_date`} where id = ${memberId} and club_id = ${club.id}`;
  revalidatePath(`/${slug}`, "layout");
  return { ok: "Saved." };
}

/** Secretary (or whoever the club lets approve scores): a round nobody confirmed in time. */
export async function approveRound(slug: string, id: string, ok: boolean) {
  const { club, member } = await requireMember(slug);
  if (!can(member, "scores")) return;
  await db()`update rounds set status = ${ok ? "confirmed" : "rejected"}, confirmed_at = now(), approved_by = ${member.id}
    where id = ${id} and club_id = ${club.id} and status = 'pending' and member_id <> ${member.id}`;
  revalidatePath(`/${slug}`, "layout");
}

/** Fix a mistake after a round is confirmed: only the secretary or someone the club allows. The handicap follows. */
export async function correctRound(slug: string, id: string, _: FormState, form: FormData): Promise<FormState> {
  const { club, member } = await requireMember(slug);
  if (!can(member, "scores")) return { error: "Only the secretary can change an attested score." };
  const r = await getRound(club.id, id);
  if (!r) return { error: "Round not found." };
  if (r.member_id === member.id) return { error: "Someone else must correct your own score." };
  const first = r.holes === 9 && r.start_hole === 10 ? 10 : 1;
  const scores: number[] = [];
  const putts: number[] = [];
  for (let i = 0; i < r.holes; i++) {
    const v = Number(form.get(`h${first + i}`));
    if (!Number.isInteger(v) || v < 1 || v > 20) return { error: `Strokes for hole ${first + i} must be 1 to 20.` };
    scores.push(v);
    const raw = form.get(`p${first + i}`);
    const p = raw == null || raw === "" ? NaN : Number(raw);
    if (Number.isInteger(p) && p >= 0 && p <= v) putts.push(p);
  }
  await db()`update rounds set scores = ${scores}, putts = ${putts.length === r.holes ? putts : r.putts},
    edited_by = ${member.id}, edited_at = now() where id = ${id}`;
  revalidatePath(`/${slug}`, "layout");
  return { ok: "Score changed. The handicap is worked out again." };
}

/** A player can take back their own round while it is waiting or was turned down. */
export async function deleteRound(slug: string, id: string) {
  const { club, member } = await requireMember(slug);
  await db()`delete from rounds where id = ${id} and club_id = ${club.id} and member_id = ${member.id} and status <> 'confirmed'`;
  revalidatePath(`/${slug}/scores`);
}

export type GhinPreview = (Matched & { oldIndex: number | null; oldOn: string | null })[];

/** Secretary: read a pasted or uploaded GHIN list and match it to members, without saving. */
export async function previewGhinList(slug: string, text: string): Promise<{ rows?: GhinPreview; error?: string }> {
  const { club, member } = await requireMember(slug);
  if (!can(member, "scores")) return { error: "Only the secretary can do this." };
  const rows = parseGhinList(String(text ?? "").slice(0, 500_000));
  if (!rows.length) return { error: "Nothing found. Paste the list with a GHIN number or name and the index on each line." };
  const members = await db()`select id, name, member_no, ghin_number, official_index::float8 as official_index,
    to_char(official_index_on, 'DD Mon YYYY') as official_on from members where club_id = ${club.id} and active`;
  const byId = new Map(members.map((m) => [m.id as string, m]));
  return {
    rows: matchGhinRows(rows, members as never).map((r) => {
      const m = r.memberId ? byId.get(r.memberId) : undefined;
      return { ...r, oldIndex: (m?.official_index as number | null) ?? null, oldOn: (m?.official_on as string | null) ?? null };
    }),
  };
}

/** Secretary: save the matched rows. Each index gets today's date. */
export async function saveGhinList(slug: string, rows: { memberId: string; ghin: string; index: number | null }[]): Promise<{ saved?: number; error?: string }> {
  const { club, member } = await requireMember(slug);
  if (!can(member, "scores")) return { error: "Only the secretary can do this." };
  let saved = 0;
  await db().begin(async (tx) => {
    for (const r of rows.slice(0, 5000)) {
      const ghin = /^\d{4,12}$/.test(String(r.ghin ?? "")) ? r.ghin : null;
      const index = r.index != null && Number.isFinite(r.index) && r.index >= -10 && r.index <= 54 ? Math.round(r.index * 10) / 10 : null;
      if (!ghin && index == null) continue;
      const res = await tx`update members set
          ghin_number = coalesce(${ghin}, ghin_number),
          official_index = ${index == null ? tx`official_index` : index},
          official_index_on = ${index == null ? tx`official_index_on` : tx`current_date`}
        where id = ${r.memberId} and club_id = ${club.id} and active`;
      saved += res.count;
    }
  });
  revalidatePath(`/${slug}`, "layout");
  return { saved };
}

/** A member adds or changes their own GHIN number and Handicap Index (for information; net scores use the club handicap). */
export async function saveMyGhin(slug: string, _: FormState, form: FormData): Promise<FormState> {
  const { club, member } = await requireMember(slug);
  const ghin = String(form.get("ghin") ?? "").replace(/\s/g, "");
  if (ghin && !/^\d{4,12}$/.test(ghin)) return { error: "The GHIN number is digits only." };
  const indexText = String(form.get("index") ?? "").trim();
  const index = indexText ? parseIndex(indexText) : null;
  if (indexText && index == null) return { error: "Handicap Index is a number from 0 to 54 (+ for plus)." };
  if (form.has("index")) {
    const sql = db();
    await sql`update members set ghin_number = ${ghin || null}, official_index = ${index},
      official_index_on = ${index == null ? null : sql`current_date`} where id = ${member.id} and club_id = ${club.id}`;
  } else await db()`update members set ghin_number = ${ghin || null} where id = ${member.id} and club_id = ${club.id}`;
  revalidatePath(`/${slug}/scores`);
  return { ok: "Saved." };
}
