import Link from "@/components/ui/Link";
import { isClubMember } from "@/lib/permissions";
import Fold from "@/components/ui/Fold";
import { clubMembers, requirePermission } from "@/lib/data";
import { matchesBetween, resultsBetween, seasons } from "@/lib/league-data";
import { deleteMatch, deleteResults } from "@/lib/league-actions";
import { DEFAULT_POINTS } from "@/lib/leagues";
import { financialYear } from "@/lib/billing";
import { addDays } from "@/lib/rules";
import { formatDate } from "@/lib/time";
import { MatchForm, ResultsForm, SeasonForm } from "@/components/leagues/LeagueForms";

export default async function ManageLeagues({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const { club, now } = await requirePermission(slug, "tournaments");
  const [all, members] = await Promise.all([seasons(club.id), clubMembers(club.id)]);
  const players = members.filter((m) => isClubMember(m)).map((m) => ({ id: m.id, name: m.name }));
  const fy = financialYear(now.date);
  const from = addDays(now.date, -365);
  const [results, matches] = await Promise.all([resultsBetween(club.id, from, now.date), matchesBetween(club.id, from, addDays(now.date, 365))]);
  const events = [...new Map(results.map((r) => [`${r.played_on}|${r.event_name}`, { ...r, n: results.filter((x) => x.played_on === r.played_on && x.event_name === r.event_name).length }])).values()];

  return (
    <div className="space-y-8">
      <div>
        <Link href={`/${slug}/leagues`} className="inline-flex min-h-11 items-center text-sm text-muted">← Order of merit</Link>
        <h1 className="mt-2">Leagues and interclub matches</h1>
      </div>
      <div className="grid gap-8 lg:grid-cols-2">
        <section className="space-y-3">
          <h2 className="font-semibold">Results</h2>
          <Fold title="Enter results">
            <ResultsForm slug={slug} members={players} today={now.date} />
          </Fold>
          {events.length > 0 && (
            <ul className="card divide-y divide-neutral-100 text-sm">
              {events.map((e) => (
                <li key={`${e.played_on}${e.event_name}`} className="flex items-center justify-between gap-2 p-3">
                  <span>{e.event_name} · {formatDate(e.played_on)} · {e.n} players</span>
                  <form action={deleteResults.bind(null, slug, e.event_name, e.played_on)}>
                    <button className="btn-quiet">Remove</button>
                  </form>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="space-y-3">
          <h2 className="font-semibold">Seasons</h2>
          {all.length > 0 && (
            <ul className="card divide-y divide-neutral-100 text-sm">
              {all.map((s) => (
                <li key={s.id} className="p-3">
                  <span className="font-medium">{s.name}</span>
                  <span className="text-neutral-500"> · {formatDate(s.starts_on)} to {formatDate(s.ends_on)} · {s.points.slice(0, 5).join(", ")}…</span>
                </li>
              ))}
            </ul>
          )}
          <Fold title="Add or edit a season" open={!all.length}>
            <SeasonForm
              slug={slug}
              defaults={{ name: fy, from: `${fy.slice(0, 4)}-04-01`, to: `${Number(fy.slice(0, 4)) + 1}-03-31`, points: (all[0]?.points ?? DEFAULT_POINTS).join(", ") }}
            />
          </Fold>
        </section>
      </div>
      <section className="space-y-3">
        <h2 className="font-semibold">Interclub matches</h2>
        <Fold title="Record a match">
          <MatchForm slug={slug} members={players} today={now.date} />
        </Fold>
        {matches.length > 0 && (
          <ul className="card divide-y divide-neutral-100 text-sm">
            {matches.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-2 p-3">
                <span>{m.opponent} · {formatDate(m.played_on)} · {m.result} {m.our_points}–{m.their_points}</span>
                <form action={deleteMatch.bind(null, slug, m.id)}>
                  <button className="btn-quiet">Remove</button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
