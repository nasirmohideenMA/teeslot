// Gross, net and Stableford totals for a card, using the club's handicap and competition rules. Pure.
import { scoreCard } from "./tournament";
import { courseHandicap, forPlayer, holeIndexes, type TeeSet } from "./handicap";

export type NineTotals = { gross: number; net: number | null; points: number | null };
export type CardTotals = {
  thru: number;
  gross: number;
  grossToPar: number;
  net: number | null;
  netToPar: number | null;
  points: number | null;
  /** Out (holes 1-9) and In (10-18), only when both nines have scores. */
  nines: [NineTotals, NineTotals] | null;
};

/**
 * Totals for one player's holes (hole number -> strokes). Net and points use the player's course handicap at full
 * allowance; with no handicap (a guest, or a member without an index yet) they stay empty.
 */
export function cardTotals(strokes: Record<number, number>, par: number[], si: number[], courseHcp: number | null): CardTotals {
  const card = Array.from({ length: 18 }, (_, i) => strokes[i + 1] ?? null);
  const r = scoreCard(card, { par, stroke_index: si }, courseHcp ?? 0);
  const has = courseHcp != null;
  const add = (c: (number | null)[], a: number) => c.slice(a, a + 9).reduce<number>((n, x) => n + (x ?? 0), 0);
  const nine = (a: number): NineTotals => ({
    gross: add(r.perHole.gross, a),
    net: has ? add(r.perHole.net, a) : null,
    points: has ? add(r.perHole.points, a) : null,
  });
  const played = (a: number) => r.perHole.gross.slice(a, a + 9).some((x) => x != null);
  return {
    nines: played(0) && played(9) ? [nine(0), nine(9)] : null,
    thru: r.thru,
    gross: r.gross,
    grossToPar: r.grossToPar,
    net: has ? r.net : null,
    netToPar: has ? r.netToPar : null,
    points: has ? r.points : null,
  };
}

/**
 * Net and points for a saved round, from the handicap the player had going into it
 * (their current one when the round doesn't count yet). History is the player's confirmed rounds, oldest first.
 */
export function roundTotals(
  r: { id: string; holes: number; start_hole: number; scores: number[]; member_lady?: boolean },
  teeSet: TeeSet,
  history: { rounds: { id: string; indexAfter: number | null }[]; index: number | null },
  official: number | null = null, // the club plays off the GHIN index and one is entered: it wins
): CardTotals & { hcp: number | null } {
  const tee = forPlayer(teeSet, r.member_lady);
  const at = history.rounds.findIndex((x) => x.id === r.id);
  const index = official ?? (at > 0 ? history.rounds[at - 1].indexAfter : at === 0 ? null : history.index);
  const hcp = index != null ? courseHandicap(index, tee) : null;
  const strokes = Object.fromEntries(holeIndexes(r).map((h, i) => [h + 1, r.scores[i]]));
  return { ...cardTotals(strokes, tee.par, tee.stroke_index, hcp), hcp };
}
