import Link from "@/components/ui/Link";
import { requireMember } from "@/lib/data";
import { db } from "@/lib/db";
import MyGhinForm from "@/components/scores/MyGhinForm";
import { bookingsToScore, handicapOf, roundsOf, roundsToConfirm, teeMap } from "@/lib/scores";
import { confirmRound, deleteRound } from "@/lib/score-actions";
import { formatIndex, stats } from "@/lib/handicap";
import { formatDate } from "@/lib/time";
import RoundList, { Scorecard } from "@/components/scores/RoundList";

export default async function ScoresPage({
  params,
  searchParams,
}: {
  params: Promise<{ club: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  const slug = (await params).club;
  const { saved } = await searchParams;
  const { club, member, now } = await requireMember(slug);
  const tees = await teeMap(club.id);
  const [history, mine, toConfirm, toScore] = await Promise.all([
    handicapOf(club.id, member.id, tees),
    roundsOf(club.id, member.id),
    roundsToConfirm(club.id, member.id),
    bookingsToScore(club.id, member.id, now.date),
  ]);
  const [me] = await db()`select official_index::float8 as v, to_char(official_index_on, 'DD Mon') as on, ghin_number
    from members where id = ${member.id}`;
  const official = me?.v != null ? me : null;
  const waiting = mine.filter((r) => r.status !== "confirmed");
  const st = stats(history.rounds, tees);
  const counted = history.rounds.reduce((n, r) => n + r.holes, 0);

  if (!tees.size)
    return (
      <div className="mx-auto max-w-lg">
        <h1>Scores</h1>
        <p className="mt-2 text-neutral-600">Score entry opens once the club adds its course rating and scorecard.</p>
      </div>
    );

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1>Scores</h1>
          <p className="text-sm text-neutral-600">
            <Link href={`/${slug}/players`} className="underline">See all players&apos; handicaps</Link>
          </p>
        </div>
        <Link href={`/${slug}/scores/new`} className="btn">Enter a score</Link>
      </div>

      {saved && (
        <p className="rounded-lg bg-green-50 p-2 text-sm text-green-800">Score sent. It counts once your partner attests it.</p>
      )}

      <div className="card grid grid-cols-3 divide-x divide-neutral-100 text-center">
        <div className="p-4">
          <div className="text-3xl font-semibold">{formatIndex(history.index)}</div>
          <div className="text-xs text-neutral-500">Club handicap index</div>
        </div>
        <div className="p-4">
          <div className="text-3xl font-semibold">{st.average18 ?? "–"}</div>
          <div className="text-xs text-neutral-500">Average 18-hole score</div>
        </div>
        <div className="p-4">
          <div className="text-3xl font-semibold">{st.best18?.gross ?? "–"}</div>
          <div className="text-xs text-neutral-500">Best 18-hole score</div>
        </div>
      </div>
      {official && (
        <p className="-mt-4 text-sm text-neutral-600" data-testid="official">
          Official GHIN index <strong>{formatIndex(official.v as number)}</strong> · updated {official.on as string}
        </p>
      )}
      {history.index == null && (
        <p className="-mt-4 text-sm text-neutral-500">
          Your index shows after 54 attested holes ({counted} so far).
        </p>
      )}

      {toConfirm.length > 0 && (
        <section>
          <h2 className="font-semibold">Attest your partners&apos; scores</h2>
          <ul className="mt-2 space-y-2">
            {toConfirm.map((r) => (
              <li key={r.id} className="card p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm">
                    <Link href={`/${slug}/scores/${r.id}`} className="underline"><strong>{r.member_name}</strong></Link> · {formatDate(r.played_on)} · {r.tee_name} ·{" "}
                    {r.holes === 18 ? "18 holes" : r.start_hole === 10 ? "Back 9" : "Front 9"} · total{" "}
                    <strong>{r.scores.reduce((a, b) => a + b, 0)}</strong>
                  </div>
                  <div className="flex gap-2">
                    <form action={confirmRound.bind(null, slug, r.id, true)}>
                      <button className="btn py-1.5 text-sm">Attest</button>
                    </form>
                    <form action={confirmRound.bind(null, slug, r.id, false)}>
                      <button className="btn-quiet">Not right</button>
                    </form>
                  </div>
                </div>
                <Scorecard scores={r.scores} start={r.start_hole} holes={r.holes} par={tees.get(r.tee_set_id)!.par} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {toScore.length > 0 && (
        <section>
          <h2 className="font-semibold">Recent rounds to score</h2>
          <ul className="card mt-2 divide-y divide-neutral-100">
            {toScore.map((b) => (
              <li key={b.id} className="flex items-center justify-between gap-2 p-3 text-sm">
                <span>
                  {formatDate(b.play_date)}, {b.tee_time}
                  {b.partners.length > 0 && <span className="text-neutral-500"> · with {b.partners.map((p) => p.name).join(", ")}</span>}
                </span>
                <Link href={`/${slug}/scores/new?booking=${b.id}`} className="btn-quiet">Enter score</Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {waiting.length > 0 && (
        <section>
          <h2 className="font-semibold">Waiting to be attested</h2>
          <ul className="card mt-2 divide-y divide-neutral-100">
            {waiting.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-2 p-3 text-sm">
                <span>
                  {formatDate(r.played_on)} · {r.scores.reduce((a, b) => a + b, 0)} ·{" "}
                  {r.status === "rejected" ? (
                    <span className="text-red-700">{r.marker_name} said this isn&apos;t right</span>
                  ) : (
                    <span className="text-neutral-500">{r.marker_name ? "waiting to be attested" : "waiting for the secretary"}</span>
                  )}
                </span>
                <form action={deleteRound.bind(null, slug, r.id)}>
                  <button className="btn-quiet">Remove</button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2 className="font-semibold">My rounds</h2>
        <RoundList rounds={history.rounds} tees={tees} slug={slug} />
      </section>

      {st.rounds > 0 && (
        <section>
          <h2 className="font-semibold">Hole by hole</h2>
          <p className="text-sm text-neutral-500">Your average strokes on each hole.</p>
          <div className="card mt-2 grid grid-cols-6 gap-px overflow-hidden bg-neutral-100 text-center text-sm sm:grid-cols-9">
            {st.perHole.map((h) => {
              const over = h.played ? h.average - h.par : 0;
              return (
                <div key={h.hole} className="bg-white p-2">
                  <div className="text-xs font-medium text-neutral-500">{h.hole}</div>
                  <div className={over >= 1.5 ? "font-semibold text-red-700" : over <= 0.3 && h.played ? "font-semibold text-green-700" : ""}>
                    {h.played ? h.average : "–"}
                  </div>
                  <div className="text-[10px] text-neutral-400">par {h.par}</div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <MyGhinForm slug={slug} ghin={(me?.ghin_number as string | null) ?? null} />
      <p className="text-xs text-neutral-500">
        Club handicap: worked out here by the World Handicap System rules. {club.rules.handicapSource === "ghin"
          ? "Net scores and competitions use your official GHIN index when the club has it, otherwise this."
          : "Net scores and competitions use this."}
      </p>
    </div>
  );
}
