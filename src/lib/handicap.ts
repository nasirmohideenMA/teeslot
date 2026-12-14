// Club handicaps, worked out the World Handicap System way. Pure functions only.
// Simplified for a club handicap: 9 and 18 hole rounds count towards the index, with no
// playing-conditions adjustment and no soft or hard cap. A 9-hole round becomes an 18-hole
// differential the WHS way: its 9-hole differential plus the expected one for the other nine.

export type TeeSet = { id: string; name: string; rating: number; slope: number; par: number[]; stroke_index: number[] };
export type RoundIn = { id: string; played_on: string; created_at?: string; holes: number; start_hole: number; scores: number[]; tee_set_id: string };

export const MAX_INDEX = 54;

/** Hole numbers (0-based) a round covers. */
export function holeIndexes(r: Pick<RoundIn, "holes" | "start_hole">): number[] {
  const first = r.holes === 9 && r.start_hole === 10 ? 9 : 0;
  return Array.from({ length: r.holes }, (_, i) => first + i);
}

export const sum = (a: number[]) => a.reduce((n, x) => n + x, 0);

export function coursePar(tee: TeeSet) {
  return sum(tee.par);
}

/** Strokes a player gets for 18 holes on these tees. */
export function courseHandicap(index: number, tee: TeeSet): number {
  return Math.round((index * tee.slope) / 113 + (tee.rating - coursePar(tee)));
}

/** Strokes received on one hole for a course handicap (negative for plus handicaps). */
export function strokesOnHole(courseHcp: number, strokeIndex: number): number {
  if (courseHcp >= 0) return Math.floor(courseHcp / 18) + (strokeIndex <= courseHcp % 18 ? 1 : 0);
  const back = -courseHcp; // a plus handicap gives strokes back from the easiest holes
  return -(Math.floor(back / 18) + (strokeIndex > 18 - (back % 18) ? 1 : 0)) || 0;
}

/** Score after capping each hole at net double bogey (par + 5 for a player with no index yet). */
export function adjustedGross(r: Pick<RoundIn, "holes" | "start_hole" | "scores">, tee: TeeSet, index: number | null): number {
  const ch = index == null ? null : courseHandicap(index, tee);
  return holeIndexes(r).reduce((total, h, i) => {
    const max = ch == null ? tee.par[h] + 5 : tee.par[h] + 2 + strokesOnHole(ch, tee.stroke_index[h]);
    return total + Math.min(r.scores[i], max);
  }, 0);
}

export function differential(ags: number, tee: TeeSet): number {
  return Math.round(((113 / tee.slope) * (ags - tee.rating)) * 10) / 10;
}

// How many of the lowest differentials count, and the adjustment, by number of rounds (WHS table).
const TABLE: [number, number][] = [
  [0, 0], [0, 0], [0, 0], [1, -2], [1, -1], [1, 0], [2, -1], [2, 0], [2, 0], [3, 0], [3, 0], [3, 0],
  [4, 0], [4, 0], [4, 0], [5, 0], [5, 0], [6, 0], [6, 0], [7, 0], [8, 0],
];

/** Handicap index from differentials, oldest first. Null until there are 3 rounds. */
export function handicapIndex(diffs: number[]): number | null {
  const recent = diffs.slice(-20);
  const [count, adj] = TABLE[recent.length];
  if (!count) return null;
  const best = [...recent].sort((a, b) => a - b).slice(0, count);
  const value = sum(best) / count + adj;
  return Math.min(MAX_INDEX, Math.round(value * 10) / 10);
}

/** WHS expected score differential for nine holes, from the player's index. */
export const expectedNine = (index: number) => index * 0.52 + 1.2;

/** 18-hole differential for a 9-hole round. With no index yet the nine is simply doubled. */
export function nineHoleDifferential(ags: number, tee: TeeSet, index: number | null): number {
  const nine = (113 / tee.slope) * (ags - tee.rating / 2);
  return Math.round((index == null ? nine * 2 : nine + expectedNine(index)) * 10) / 10;
}

export type ScoredRound = RoundIn & {
  gross: number;
  toPar: number;
  adjusted: number | null;
  differential: number | null; // 18-hole equivalent
  indexAfter: number | null;
};

/** Walk a player's confirmed rounds in date order, working out each differential and the index after it. */
export function scoreHistory(rounds: RoundIn[], tees: Map<string, TeeSet>): { rounds: ScoredRound[]; index: number | null } {
  const ordered = [...rounds].sort((a, b) =>
    a.played_on === b.played_on ? String(a.created_at ?? "").localeCompare(String(b.created_at ?? "")) : a.played_on.localeCompare(b.played_on),
  );
  const diffs: number[] = [];
  let index: number | null = null;
  const out: ScoredRound[] = [];
  for (const r of ordered) {
    const tee = tees.get(r.tee_set_id);
    if (!tee) continue;
    const par = sum(holeIndexes(r).map((h) => tee.par[h]));
    const gross = sum(r.scores);
    let adjusted: number | null = null;
    let diff: number | null = null;
    adjusted = adjustedGross(r, tee, index);
    diff = r.holes === 18 ? differential(adjusted, tee) : nineHoleDifferential(adjusted, tee, index);
    diffs.push(diff);
    index = handicapIndex(diffs);
    out.push({ ...r, gross, toPar: gross - par, adjusted, differential: diff, indexAfter: index });
  }
  return { rounds: out, index };
}

export type Stats = {
  rounds: number;
  average18: number | null;
  best18: ScoredRound | null;
  perHole: { hole: number; par: number; average: number; played: number }[];
};

export function stats(scored: ScoredRound[], tees: Map<string, TeeSet>, mainTee?: TeeSet): Stats {
  const full = scored.filter((r) => r.holes === 18);
  const totals = Array.from({ length: 18 }, () => ({ strokes: 0, played: 0 }));
  for (const r of scored) holeIndexes(r).forEach((h, i) => ((totals[h].strokes += r.scores[i]), totals[h].played++));
  const parTee = mainTee ?? tees.values().next().value;
  return {
    rounds: scored.length,
    average18: full.length ? Math.round((sum(full.map((r) => r.gross)) / full.length) * 10) / 10 : null,
    best18: full.reduce<ScoredRound | null>((b, r) => (!b || r.gross < b.gross ? r : b), null),
    perHole: totals.map((t, h) => ({
      hole: h + 1,
      par: parTee?.par[h] ?? 0,
      average: t.played ? Math.round((t.strokes / t.played) * 10) / 10 : 0,
      played: t.played,
    })),
  };
}

/** "4 4 3 5 ..." or "4,4,3,5,..." -> 18 numbers, or null. */
export function parseHoles(text: string): number[] | null {
  const nums = text.split(/[\s,]+/).filter(Boolean).map(Number);
  return nums.length === 18 && nums.every((n) => Number.isInteger(n) && n > 0) ? nums : null;
}

export function formatIndex(i: number | null): string {
  if (i == null) return "–";
  return i < 0 ? `+${(-i).toFixed(1)}` : i.toFixed(1);
}
