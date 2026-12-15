// Order of merit and interclub matches. Pure functions only.

export const DEFAULT_POINTS = [100, 80, 65, 55, 50, 45, 40, 36, 32, 29, 26, 24, 22, 20, 18, 16, 14, 12, 10, 8];

/** Points for a finishing position (1 = winner) on a season's scale; 0 beyond the end of the scale. */
export function pointsFor(position: number, scale: number[]): number {
  return Number.isInteger(position) && position >= 1 ? (scale[position - 1] ?? 0) : 0;
}

/** "100, 80, 65" -> [100, 80, 65]. Returns null if any value is not a whole number of 0 or more. */
export function parseScale(text: string): number[] | null {
  const parts = text.split(/[\s,;]+/).filter(Boolean);
  if (!parts.length) return null;
  const nums = parts.map(Number);
  return nums.every((n) => Number.isInteger(n) && n >= 0) ? nums : null;
}

/** member_id is null for a player who is not on the member list (name only). */
export type ResultLine = { member_id: string | null; name: string; event_name: string; played_on: string; position: number; points: number };

export type MeritRow = { key: string; rank: number; member_id: string | null; name: string; points: number; events: number; wins: number; best: number };

/** Season table: most points first; ties broken by wins, then best finish. Equal players share a rank. */
export function orderOfMerit(results: ResultLine[]): MeritRow[] {
  const by = new Map<string, MeritRow>();
  for (const r of results) {
    const key = r.member_id ?? `name:${r.name}`;
    const row = by.get(key) ?? { key, rank: 0, member_id: r.member_id, name: r.name, points: 0, events: 0, wins: 0, best: Infinity };
    row.points += r.points;
    row.events += 1;
    if (r.position === 1) row.wins += 1;
    row.best = Math.min(row.best, r.position);
    by.set(key, row);
  }
  const rows = [...by.values()].sort(
    (a, b) => b.points - a.points || b.wins - a.wins || a.best - b.best || a.name.localeCompare(b.name),
  );
  rows.forEach((r, i) => {
    const prev = rows[i - 1];
    r.rank = prev && prev.points === r.points && prev.wins === r.wins && prev.best === r.best ? prev.rank : i + 1;
  });
  return rows;
}

export type GameResult = "won" | "lost" | "halved";

/** A match is decided on games: 1 point a win, half a point a halved game. */
export function matchResult(games: { result: GameResult }[]): { ours: number; theirs: number; result: GameResult | "pending" } {
  let ours = 0;
  let theirs = 0;
  for (const g of games) {
    if (g.result === "won") ours += 1;
    else if (g.result === "lost") theirs += 1;
    else {
      ours += 0.5;
      theirs += 0.5;
    }
  }
  const result = !games.length ? "pending" : ours > theirs ? "won" : ours < theirs ? "lost" : "halved";
  return { ours, theirs, result };
}

export function seasonRecord(matches: { result: string }[]) {
  const n = (r: string) => matches.filter((m) => m.result === r).length;
  return { played: matches.filter((m) => m.result !== "pending").length, won: n("won"), lost: n("lost"), halved: n("halved") };
}

export const formatPoints = (p: number) => (Number.isInteger(p) ? String(p) : p.toFixed(1));
