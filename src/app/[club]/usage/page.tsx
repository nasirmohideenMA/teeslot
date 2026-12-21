import { notFound } from "next/navigation";
import Link from "@/components/ui/Link";
import Icon from "@/components/ui/Icon";
import { PageHead } from "@/components/ui/Rows";
import { StatStrip } from "@/components/manage/Tiles";
import { requireMember } from "@/lib/data";
import { db } from "@/lib/db";
import { addDays } from "@/lib/rules";
import { formatDate } from "@/lib/time";
import { AREA_LABEL, ago, clockIndia, formatBytes } from "@/lib/usage";
import type { Area } from "@/lib/usage-track";

export const dynamic = "force-dynamic";

const PERIODS = [
  ["1", "Today"],
  ["7", "7 days"],
  ["30", "30 days"],
] as const;

/** Owner only: who uses the app, when, which parts, and roughly how much data. */
export default async function UsagePage({
  params,
  searchParams,
}: {
  params: Promise<{ club: string }>;
  searchParams: Promise<{ d?: string; m?: string }>;
}) {
  const slug = (await params).club;
  const sp = await searchParams;
  const { club, member, now } = await requireMember(slug);
  if (!member.is_owner) notFound();
  const d = PERIODS.some(([k]) => k === sp.d) ? Number(sp.d) : 7;
  const from = addDays(now.date, -(d - 1));
  const href = (q: { d?: number; m?: string }) => {
    const u = new URLSearchParams();
    if ((q.d ?? d) !== 7) u.set("d", String(q.d ?? d));
    if (q.m) u.set("m", q.m);
    const s = u.toString();
    return `/${slug}/usage${s ? `?${s}` : ""}`;
  };
  const periods = (
    <nav className="seg mb-4" aria-label="Period">
      {PERIODS.map(([k, label]) => (
        <Link key={k} href={href({ d: Number(k), m: sp.m })} aria-current={d === Number(k) ? "page" : undefined}>
          {label}
        </Link>
      ))}
    </nav>
  );
  const sql = db();

  if (sp.m) {
    const [person] = await sql`select id, name from members where id = ${sp.m} and club_id = ${club.id}`.catch(() => []);
    if (!person) notFound();
    const [rows, [seen]] = await Promise.all([
      sql`select to_char(day, 'YYYY-MM-DD') as day, area, requests, bytes::float8 as bytes, first_at, last_at
          from usage_daily where member_id = ${person.id} and day >= ${from} order by day desc`,
      sql`select max(last_at) as last from usage_daily where member_id = ${person.id}`,
    ]);
    const use = rows.filter((r) => r.area !== "signin");
    const days = [...new Set(use.map((r) => r.day as string))];
    const total = (k: "requests" | "bytes") => use.reduce((n, r) => n + Number(r[k]), 0);
    return (
      <div className="mx-auto max-w-lg sm:max-w-2xl">
        <PageHead
          title={person.name}
          back={{ href: href({}), label: "Usage" }}
          sub={seen?.last ? `Last seen ${ago(seen.last).toLowerCase()}` : "Has not used the app yet"}
        />
        {periods}
        <StatStrip
          stats={[
            { label: "Days", value: String(days.length), sub: `of ${d}` },
            { label: "Sign-ins", value: String(rows.filter((r) => r.area === "signin").reduce((n, r) => n + r.requests, 0)), sub: "new sign-ins" },
            { label: "Visits", value: String(total("requests")), sub: "screens and taps" },
            { label: "Data", value: formatBytes(total("bytes")), sub: "approximate" },
          ]}
        />
        <Features rows={use as unknown as Row[]} />
        {days.length > 0 && (
          <section>
            <h2 className="section-title">Days</h2>
            <div className="list">
              {days.map((day) => {
                const r = use.filter((x) => x.day === day);
                const first = new Date(Math.min(...r.map((x) => +new Date(x.first_at))));
                const last = new Date(Math.max(...r.map((x) => +new Date(x.last_at))));
                const top = [...r].sort((a, b) => b.requests - a.requests).slice(0, 2).map((x) => AREA_LABEL[x.area as Area] ?? x.area);
                return (
                  <div key={day} className="row">
                    <div className="min-w-0 flex-1">
                      <div className="font-medium">{day === now.date ? "Today" : formatDate(day)}</div>
                      <div className="truncate text-sm text-muted">{top.join(", ")}</div>
                    </div>
                    <div className="shrink-0 text-right text-sm">
                      <div className="tabular-nums">
                        {clockIndia(first)} to {clockIndia(last)}
                      </div>
                      <div className="text-muted tabular-nums">{formatBytes(r.reduce((n, x) => n + Number(x.bytes), 0))}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </div>
    );
  }

  const [people, areas, [{ members }], quiet] = await Promise.all([
    sql`select m.id, m.name,
               count(distinct u.day) filter (where u.area <> 'signin')::int as days,
               coalesce(sum(u.requests) filter (where u.area <> 'signin'), 0)::int as visits,
               coalesce(sum(u.requests) filter (where u.area = 'signin'), 0)::int as signins,
               coalesce(sum(u.bytes), 0)::float8 as bytes,
               max(u.last_at) as last
        from usage_daily u join members m on m.id = u.member_id
        where u.club_id = ${club.id} and u.day >= ${from}
        group by m.id order by max(u.last_at) desc`,
    sql`select area, sum(requests)::int as requests, count(distinct member_id)::int as people, sum(bytes)::float8 as bytes
        from usage_daily where club_id = ${club.id} and day >= ${from} and area <> 'signin' group by area`,
    sql`select count(*)::int as members from members where club_id = ${club.id} and active`,
    sql`select name from members m where club_id = ${club.id} and active
          and not exists (select 1 from usage_daily u where u.member_id = m.id and u.day >= ${from})
        order by name`,
  ]);
  const sum = (k: "visits" | "signins" | "bytes") => people.reduce((n, p) => n + Number(p[k]), 0);

  return (
    <div className="mx-auto max-w-lg sm:max-w-2xl">
      <PageHead title="Who uses the app" back={{ href: `/${slug}/manage`, label: "Manage" }} sub="Only you can see this." />
      {periods}
      <StatStrip
        stats={[
          { label: "People", value: String(people.length), sub: `of ${members} members` },
          { label: "Sign-ins", value: String(sum("signins")), sub: "new sign-ins" },
          { label: "Visits", value: String(sum("visits")), sub: "screens and taps" },
          { label: "Data", value: formatBytes(sum("bytes")), sub: "approximate" },
        ]}
      />
      <Features rows={areas as unknown as Row[]} showPeople />
      <section>
        <h2 className="section-title">People</h2>
        {people.length ? (
          <div className="list" data-testid="usage-people">
            {people.map((p) => (
              <Link key={p.id} href={href({ m: p.id })} className="row">
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{p.name}</div>
                  <div className="truncate text-sm text-muted">
                    {p.days} {p.days === 1 ? "day" : "days"} · {p.visits} visits · {formatBytes(Number(p.bytes))}
                  </div>
                </div>
                <span className="shrink-0 text-sm text-muted">{p.last ? ago(p.last) : ""}</span>
                <Icon name="chevron" className="chev size-4" />
              </Link>
            ))}
          </div>
        ) : (
          <p className="muted text-sm">Nobody has used the app in this period.</p>
        )}
      </section>
      {quiet.length > 0 && (
        <details className="fold card mt-5 px-4">
          <summary>
            {quiet.length} {quiet.length === 1 ? "member has" : "members have"} not opened it
          </summary>
          <p className="pb-4 text-sm text-muted">{quiet.map((q) => q.name).join(", ")}</p>
        </details>
      )}
      <p className="mt-5 text-xs text-muted">
        Data is approximate: what the app sent to each person. Pictures and app files their phone keeps are not counted.
      </p>
    </div>
  );
}

type Row = { area: string; requests: number; people?: number };

/** Which parts of the app are used, as simple bars, most used first. */
function Features({ rows, showPeople }: { rows: Row[]; showPeople?: boolean }) {
  const byArea = new Map<string, Row>();
  for (const r of rows) {
    const cur = byArea.get(r.area);
    byArea.set(r.area, cur ? { ...cur, requests: cur.requests + r.requests } : { ...r });
  }
  const list = [...byArea.values()].sort((a, b) => b.requests - a.requests);
  if (!list.length) return null;
  const max = Math.max(...list.map((r) => r.requests));
  return (
    <section>
      <h2 className="section-title">Features used</h2>
      <div className="card space-y-3 p-4" data-testid="usage-features">
        {list.map((r) => (
          <div key={r.area}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="font-medium">{AREA_LABEL[r.area as Area] ?? r.area}</span>
              <span className="text-muted tabular-nums">
                {r.requests}
                {showPeople && r.people != null ? ` · ${r.people} ${r.people === 1 ? "person" : "people"}` : ""}
              </span>
            </div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-sunken">
              <div className="h-full rounded-full bg-brand" style={{ width: `${Math.max(3, (r.requests / max) * 100)}%` }} />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
