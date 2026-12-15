// Club handicaps, worked out the World Handicap System way. Pure functions only.
// Follows the Rules of Handicapping: net double bogey, 54 holes for a first index (9-hole rounds
// paired until then), the expected nine for 9-hole rounds once there is an index, exceptional score
// reduction, and the soft and hard caps from the Low Handicap Index. Not done: the daily playing
// conditions calculation (PCC), which needs every score of the day across the club.

export type TeeSet = {
  id: string;
  name: string;
  rating: number;
  slope: number;
  par: number[];
  stroke_index: number[];
  /** Scorecard yards per hole, when the club has entered them. */
  yards?: number[] | null;
  ladies_rating?: number | null;
  ladies_slope?: number | null;
};
export type RoundIn = {
  id: string;
  played_on: string;
  created_at?: string;
  holes: number;
  start_hole: number;
  scores: number[];
  tee_set_id: string;
  /** The player is a lady member: the ladies' rating and slope apply. */
  member_lady?: boolean;
  /** 'history': a past round brought in from the club's previous app, with totals only (no hole scores). */
  source?: "app" | "history";
  gross_total?: number | null;
  adjusted_total?: number | null;
  given_diff?: number | null;
  given_index?: number | null;
  /** Played at another course (history only). */
  course_name?: string | null;
  tee_label?: string | null;
};

/** A past round from the previous app: totals only, no hole-by-hole card. */
export const isHistory = (r: Pick<RoundIn, "source">) => r.source === "history";

/** The round's gross score: the hole scores added up, or the total brought in with a past round. */
export const grossOf = (r: Pick<RoundIn, "source" | "scores" | "gross_total">) =>
  isHistory(r) ? Number(r.gross_total ?? 0) : r.scores.reduce((n, x) => n + x, 0);

/** The tees as a player sees them: lady members get the ladies' rating and slope where the club has entered them. */
export function forPlayer<T extends TeeSet>(tee: T, lady: boolean | null | undefined): T {
  return lady && tee.ladies_rating != null && tee.ladies_slope != null
    ? { ...tee, rating: Number(tee.ladies_rating), slope: tee.ladies_slope }
    : tee;
}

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

/** 18-hole differential for a 9-hole round, once the player has an index: the nine plus the expected nine. */
export function nineHoleDifferential(ags: number, tee: TeeSet, index: number | null): number {
  const nine = nineOnly(ags, tee);
  return round1(index == null ? nine * 2 : nine + expectedNine(index));
}

/** The 9-hole score differential on its own. */
export const nineOnly = (ags: number, tee: TeeSet) => (113 / tee.slope) * (ags - tee.rating / 2);

const round1 = (n: number) => Math.round(n * 10) / 10;

export type ScoredRound = RoundIn & {
  gross: number;
  toPar: number;
  adjusted: number | null;
  differential: number | null; // 18-hole equivalent; null for a nine waiting for its partner nine
  indexAfter: number | null;
};

/** Days between two YYYY-MM-DD dates. */
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

/**
 * Walk a player's confirmed rounds in date order, working out each differential and the index after it.
 * - Before a first index, 9-hole rounds are paired into 18-hole differentials (so 54 holes are needed).
 * - Exceptional score: a differential 7.0 or more below the index takes 1 (10.0 or more: 2) off it
 *   and off the 19 before it.
 * - Caps: once there are 20 differentials, a rise of more than 3.0 over the lowest index of the past
 *   365 days is halved, and the index never goes more than 5.0 above it.
 */
export function scoreHistory(rounds: RoundIn[], tees: Map<string, TeeSet>): { rounds: ScoredRound[]; index: number | null; low: number | null } {
  const ordered = [...rounds].sort((a, b) =>
    a.played_on === b.played_on ? String(a.created_at ?? "").localeCompare(String(b.created_at ?? "")) : a.played_on.localeCompare(b.played_on),
  );
  const diffs: { value: number; esr: number }[] = [];
  const history: { date: string; index: number }[] = [];
  let index: number | null = null;
  let low: number | null = null;
  let waiting: number | null = null; // a 9-hole differential waiting for a second nine
  const out: ScoredRound[] = [];
  for (const r of ordered) {
    const set = tees.get(r.tee_set_id);
    if (!set) continue;
    const tee = forPlayer(set, r.member_lady);
    const par = sum(holeIndexes(r).map((h) => tee.par[h]));
    if (isHistory(r)) {
      // Brought in from the previous app: keep its own differential and the index it gave after the round.
      const gross = grossOf(r);
      const diff = r.given_diff == null ? null : Number(r.given_diff);
      if (diff != null) {
        diffs.push({ value: diff, esr: 0 });
        index = r.given_index == null ? handicapIndex(diffs.map((d) => round1(d.value - d.esr))) : Number(r.given_index);
        if (index != null) history.push({ date: r.played_on, index });
      }
      out.push({ ...r, gross, toPar: r.course_name ? NaN : gross - par, adjusted: r.adjusted_total ?? null, differential: diff, indexAfter: index });
      continue;
    }
    const gross = sum(r.scores);
    const adjusted = adjustedGross(r, tee, index);
    let diff: number | null;
    if (r.holes === 18) diff = differential(adjusted, tee);
    else if (index != null) diff = nineHoleDifferential(adjusted, tee, index);
    else if (waiting == null) {
      waiting = nineOnly(adjusted, tee);
      diff = null;
    } else {
      diff = round1(waiting + nineOnly(adjusted, tee));
      waiting = null;
    }
    if (diff != null) {
      diffs.push({ value: diff, esr: 0 });
      if (index != null && index - diff >= 7) {
        const cut = index - diff >= 10 ? 2 : 1;
        for (const d of diffs.slice(-20)) d.esr += cut;
      }
      let next = handicapIndex(diffs.map((d) => round1(d.value - d.esr)));
      // The Low Handicap Index: lowest index in the 365 days before this round, once 20 scores are in.
      const year = history.filter((h) => daysBetween(h.date, r.played_on) <= 365);
      low = diffs.length >= 20 && year.length ? Math.min(...year.map((h) => h.index)) : null;
      if (next != null && low != null && next - low > 3) {
        next = round1(Math.min(low + 3 + (next - low - 3) / 2, low + 5));
      }
      index = next;
      if (index != null) history.push({ date: r.played_on, index });
    }
    out.push({ ...r, gross, toPar: gross - par, adjusted, differential: diff, indexAfter: index });
  }
  return { rounds: out, index, low };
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
  for (const r of scored.filter((x) => !isHistory(x))) holeIndexes(r).forEach((h, i) => ((totals[h].strokes += r.scores[i]), totals[h].played++));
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

export type TrailPoint = { v: number; on: string };

/**
 * The last few handicap updates for the Home chart, oldest first: the index after each round, and the
 * official (GHIN) index as the latest point when the club plays off it and one is entered.
 */
export function handicapTrail(
  rounds: { played_on: string; indexAfter: number | null }[],
  official: { v: number; on: string | null } | null,
  max = 10,
): TrailPoint[] {
  const pts: TrailPoint[] = rounds.filter((r) => r.indexAfter != null).map((r) => ({ v: r.indexAfter as number, on: r.played_on }));
  if (official) {
    const on = official.on ?? pts.at(-1)?.on ?? "";
    const before = pts.filter((p) => p.on <= on);
    before.push({ v: official.v, on });
    return before.slice(-max);
  }
  return pts.slice(-max);
}
