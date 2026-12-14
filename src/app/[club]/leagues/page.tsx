import Link from "next/link";
import Icon from "@/components/ui/Icon";
import { requireMember } from "@/lib/data";
import { can } from "@/lib/permissions";
import { matchesBetween, resultsBetween, seasons } from "@/lib/league-data";
import { formatPoints, orderOfMerit, seasonRecord } from "@/lib/leagues";
import { formatDate } from "@/lib/time";

export default async function LeaguesPage({
  params,
  searchParams,
}: {
  params: Promise<{ club: string }>;
  searchParams: Promise<{ season?: string }>;
}) {
  const slug = (await params).club;
  const sp = await searchParams;
  const { club, member, now } = await requireMember(slug);
  const all = await seasons(club.id);
  const current = all.find((s) => s.starts_on <= now.date && s.ends_on >= now.date) ?? all[0];
  const season = all.find((s) => s.id === sp.season) ?? current;
  const staff = can(member, "tournaments");

  if (!season)
    return (
      <div className="mx-auto max-w-2xl">
        <h1>Order of merit</h1>
        <p className="card mt-4 p-5 text-center text-sm text-muted">The club hasn&apos;t started a season yet.</p>
        {staff && <Link href={`/${slug}/leagues/manage`} className="btn mt-4">Set up a season</Link>}
      </div>
    );

  const [results, matches] = await Promise.all([
    resultsBetween(club.id, season.starts_on, season.ends_on),
    matchesBetween(club.id, season.starts_on, season.ends_on),
  ]);
  const table = orderOfMerit(results);
  const events = [...new Map(results.map((r) => [`${r.played_on}|${r.event_name}`, r])).values()];
  const winners = (r: { played_on: string; event_name: string }) =>
    results.filter((x) => x.played_on === r.played_on && x.event_name === r.event_name && x.position === 1).map((x) => x.name);
  const rec = seasonRecord(matches);
  const me = table.find((r) => r.member_id === member.id);

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold tracking-wide text-muted uppercase">Order of merit</p>
          <h1>{season.name}</h1>
          <p className="text-sm text-muted">
            {formatDate(season.starts_on)} to {formatDate(season.ends_on)} · {events.length} {events.length === 1 ? "event" : "events"}
          </p>
        </div>
        {staff && <Link href={`/${slug}/leagues/manage`} className="btn-quiet">Enter results</Link>}
      </div>

      {all.length > 1 && (
        <nav className="seg">
          {all.map((s) => (
            <Link key={s.id} href={`/${slug}/leagues?season=${s.id}`} aria-current={s.id === season.id ? "page" : undefined}>
              {s.name}
            </Link>
          ))}
        </nav>
      )}

      {me && (
        <dl className="grid grid-cols-3 divide-x divide-line rounded-[var(--radius-card)] bg-brand text-center text-white shadow-lg shadow-brand/15">
          <MeFact label="Your place" value={String(me.rank)} />
          <MeFact label="Points" value={String(me.points)} />
          <MeFact label="Events" value={String(me.events)} />
        </dl>
      )}

      {table.length ? (
        <div className="card overflow-x-auto">
          <MeritTable rows={table.slice(0, TOP)} me={member.id} />
          {table.length > TOP && (
            <details className="fold border-t border-line">
              <summary className="px-4 text-sm text-brand">Show all {table.length} players</summary>
              <MeritTable rows={table.slice(TOP)} me={member.id} head={false} />
            </details>
          )}
        </div>
      ) : (
        <p className="card p-5 text-center text-sm text-muted">No results yet this season.</p>
      )}

      {events.length > 0 && (
        <section>
          <h2 className="section-title">Events this season</h2>
          <ul className="list text-sm">
            {events.map((e) => (
              <li key={`${e.played_on}${e.event_name}`} className="row">
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{e.event_name}</div>
                  <div className="text-muted">{formatDate(e.played_on)}</div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5 text-right">
                  <Icon name="trophy" className="size-4 text-amber-500" />
                  {winners(e).join(", ") || "–"}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2 className="section-title">Interclub matches</h2>
        <p className="px-1 text-sm text-muted">
          Played {rec.played} · won {rec.won} · lost {rec.lost} · halved {rec.halved}
        </p>
        <ul className="mt-2 space-y-2">
          {matches.map((m) => (
            <li key={m.id} className="card px-4 py-3 text-sm">
              <details>
                <summary className="flex cursor-pointer list-none items-center justify-between gap-2">
                  <span>
                    <span className="font-medium">{m.opponent}</span>
                    <span className="text-neutral-500"> · {formatDate(m.played_on)} · {m.home_away === "home" ? "Home" : "Away"}{m.venue ? `, ${m.venue}` : ""}</span>
                  </span>
                  <span className={`shrink-0 font-semibold ${m.result === "won" ? "text-brand" : m.result === "lost" ? "text-red-700" : "text-muted"}`}>
                    {m.result === "pending" ? "–" : `${m.result === "won" ? "Won" : m.result === "lost" ? "Lost" : "Halved"} ${formatPoints(m.our_points)}–${formatPoints(m.their_points)}`}
                  </span>
                </summary>
                <ul className="mt-2 space-y-1 border-t border-neutral-100 pt-2">
                  {m.games.map((g) => (
                    <li key={g.game_no} className="flex justify-between gap-2">
                      <span>{g.players.join(" & ")} <span className="text-neutral-500">v {g.opponents || "–"}</span></span>
                      <span>{g.result === "won" ? "Won" : g.result === "lost" ? "Lost" : "Halved"}{g.score ? ` ${g.score}` : ""}</span>
                    </li>
                  ))}
                  {m.notes && <li className="text-neutral-500">{m.notes}</li>}
                </ul>
              </details>
            </li>
          ))}
          {!matches.length && <li className="card p-5 text-center text-sm text-muted">No matches this season yet.</li>}
        </ul>
      </section>
    </div>
  );
}

const TOP = 10;

function MeFact({ label, value }: { label: string; value: string }) {
  return (
    <div className="border-white/15 px-2 py-3">
      <dt className="text-[11px] font-semibold tracking-wide text-white/75 uppercase">{label}</dt>
      <dd className="mt-0.5 text-2xl font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

function MeritTable({ rows, me, head = true }: { rows: ReturnType<typeof orderOfMerit>; me: string; head?: boolean }) {
  return (
    <table className="w-full text-left text-sm">
      {head && (
        <thead className="text-[11px] font-semibold tracking-wide text-muted uppercase">
          <tr>
            <th className="w-14 py-2 pr-2 pl-4 font-semibold">#</th>
            <th className="px-2 py-2 font-semibold">Player</th>
            <th className="w-16 px-2 py-2 text-right font-semibold">Events</th>
            <th className="w-14 px-2 py-2 text-right font-semibold">Wins</th>
            <th className="w-16 py-2 pr-4 pl-2 text-right font-semibold">Points</th>
          </tr>
        </thead>
      )}
      <tbody>
        {rows.map((r) => (
          <tr key={r.member_id} className={`border-t border-line ${r.member_id === me ? "bg-brand-soft" : ""}`}>
            <td className="w-14 py-2.5 pr-2 pl-4">
              <span
                className={`inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs font-semibold tabular-nums ${
                  r.rank === 1 ? "bg-brand text-white" : r.rank <= 3 ? "bg-brand-soft text-brand" : "text-muted"
                }`}
              >
                {r.rank}
              </span>
            </td>
            <td className="px-2 py-2.5 font-medium">{r.name}</td>
            <td className="w-16 px-2 py-2.5 text-right text-muted tabular-nums">{r.events}</td>
            <td className="w-14 px-2 py-2.5 text-right text-muted tabular-nums">{r.wins}</td>
            <td className="w-16 py-2.5 pr-4 pl-2 text-right font-semibold tabular-nums">{r.points}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
