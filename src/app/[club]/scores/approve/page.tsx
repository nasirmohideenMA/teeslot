import Link from "next/link";
import { requirePermission } from "@/lib/data";
import { roundsForApproval, teeMap } from "@/lib/scores";
import { approveRound } from "@/lib/score-actions";
import { formatDate } from "@/lib/time";
import { Scorecard } from "@/components/scores/RoundList";

/** Secretary: rounds no partner confirmed in the club's days, and rounds played with no other member. */
export default async function ApproveScores({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const { club, member } = await requirePermission(slug, "scores");
  const [list, tees] = await Promise.all([roundsForApproval(club.id), teeMap(club.id)]);
  const rounds = list.filter((r) => r.member_id !== member.id);

  return (
    <div className="mx-auto max-w-lg">
      <Link href={`/${slug}/manage`} className="inline-flex min-h-11 items-center text-sm text-muted">← Manage</Link>
      <h1>Scores to approve</h1>
      <p className="muted mt-1">
        Rounds not accepted or confirmed within {club.rules.confirmDays} {club.rules.confirmDays === 1 ? "day" : "days"}, played with no other member, or a player says the card is wrong.
      </p>
      {rounds.length === 0 ? (
        <p className="card mt-4 p-4 text-neutral-600">Nothing waiting.</p>
      ) : (
        <ul className="mt-4 space-y-2" data-testid="approve-list">
          {rounds.map((r) => (
            <li key={r.id} className="card p-3">
              <Link href={`/${slug}/scores/${r.id}`} className="block text-sm">
                <strong>{r.member_name}</strong> · {formatDate(r.played_on)} · {r.holes === 18 ? "18 holes" : r.start_hole === 10 ? "Back 9" : "Front 9"} · total{" "}
                <strong>{r.scores.reduce((a, b) => a + b, 0)}</strong>
                <span className="block text-xs text-muted">{r.disputed_at ? "Player says the card isn't right: open it to correct" : !r.attested_at ? "Player did not accept the score in time" : r.marker_name ? "Partner did not confirm in time" : "No other member in the group"}</span>
              </Link>
              <Scorecard scores={r.scores} start={r.start_hole} holes={r.holes} par={tees.get(r.tee_set_id)?.par ?? Array(18).fill(4)} />
              <div className="mt-2 flex gap-2">
                <form action={approveRound.bind(null, slug, r.id, true)} className="flex-1">
                  <button className="btn w-full py-2">Approve</button>
                </form>
                <form action={approveRound.bind(null, slug, r.id, false)}>
                  <button className="btn-quiet">Not right</button>
                </form>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
