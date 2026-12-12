import Link from "next/link";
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
        <h1 className="text-xl font-semibold">Order of merit</h1>
        <p className="mt-2 text-neutral-600">The club hasn&apos;t started a season yet.</p>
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

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Order of merit {season.name}</h1>
          <p className="text-sm text-neutral-600">
            {formatDate(season.starts_on)} to {formatDate(season.ends_on)} · {events.length} {events.length === 1 ? "event" : "events"}
          </p>
        </div>
        {staff && <Link href={`/${slug}/leagues/manage`} className="btn-quiet">Enter results</Link>}
      </div>

      {all.length > 1 && (
        <div className="flex flex-wrap gap-2 text-sm">
          {all.map((s) => (
            <Link key={s.id} href={`/${slug}/leagues?season=${s.id}`} className={`rounded-md px-3 py-1.5 ${s.id === season.id ? "bg-brand text-white" : "border border-neutral-200 bg-white"}`}>
              {s.name}
            </Link>
          ))}
        </div>
      )}

      <div className="card overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-neutral-200 text-neutral-500">
            <tr>
              <th className="p-2 w-10">#</th>
              <th className="p-2">Player</th>
              <th className="p-2 text-right">Events</th>
              <th className="p-2 text-right">Wins</th>
              <th className="p-2 text-right">Points</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {table.map((r) => (
              <tr key={r.member_id} className={r.member_id === member.id ? "bg-green-50" : ""}>
                <td className="p-2 text-neutral-500">{r.rank}</td>
                <td className="p-2 font-medium">{r.name}</td>
                <td className="p-2 text-right">{r.events}</td>
                <td className="p-2 text-right">{r.wins}</td>
                <td className="p-2 text-right font-semibold">{r.points}</td>
              </tr>
            ))}
            {!table.length && (
              <tr>
                <td colSpan={5} className="p-3 text-neutral-500">No results yet this season.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {events.length > 0 && (
        <section>
          <h2 className="font-semibold">Events this season</h2>
          <ul className="card mt-2 divide-y divide-neutral-100 text-sm">
            {events.map((e) => (
              <li key={`${e.played_on}${e.event_name}`} className="flex justify-between gap-2 p-3">
                <span>
                  {e.event_name} <span className="text-neutral-500">· {formatDate(e.played_on)}</span>
                </span>
                <span className="text-neutral-600">Won by {winners(e).join(", ") || "–"}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2 className="font-semibold">Interclub matches</h2>
        <p className="text-sm text-neutral-600">
          Played {rec.played} · won {rec.won} · lost {rec.lost} · halved {rec.halved}
        </p>
        <ul className="mt-2 space-y-2">
          {matches.map((m) => (
            <li key={m.id} className="card p-3 text-sm">
              <details>
                <summary className="flex cursor-pointer list-none items-center justify-between gap-2">
                  <span>
                    <span className="font-medium">{m.opponent}</span>
                    <span className="text-neutral-500"> · {formatDate(m.played_on)} · {m.home_away === "home" ? "Home" : "Away"}{m.venue ? `, ${m.venue}` : ""}</span>
                  </span>
                  <span className={`shrink-0 font-semibold ${m.result === "won" ? "text-green-700" : m.result === "lost" ? "text-red-700" : ""}`}>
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
          {!matches.length && <li className="card p-3 text-sm text-neutral-600">No matches this season yet.</li>}
        </ul>
      </section>
    </div>
  );
}
