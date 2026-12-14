// Competition scoring, draws and brackets. Pure functions only, so they are easy to test.
import { courseHandicap, forPlayer, strokesOnHole, sum, type TeeSet } from "./handicap";

export type Format = "individual" | "fourball" | "scramble" | "matchplay";
export type Scoring = "stroke" | "stableford";
export type Hole = { par: number[]; stroke_index: number[] };

export const FORMAT_LABEL: Record<Format, string> = {
  individual: "Individual",
  fourball: "Fourball better-ball (pairs)",
  scramble: "Scramble (teams)",
  matchplay: "Match play knockout",
};

export function formatName(format: Format, scoring: Scoring, teamSize: number): string {
  if (format === "individual") return scoring === "stableford" ? "Stableford" : "Stroke play";
  if (format === "fourball") return `Fourball better-ball ${scoring === "stableford" ? "Stableford" : "stroke play"}`;
  if (format === "scramble") return `${teamSize}-person scramble`;
  return "Match play knockout";
}

// ---------- handicap allowances (World Handicap System recommendations) ----------

/** The usual allowance: a percentage of course handicap, or for a scramble one per player, low to high. */
export function defaultAllowance(format: Format, teamSize = 4): { pct: number; team: number[] } {
  if (format === "fourball") return { pct: 85, team: [] };
  if (format === "matchplay") return { pct: 100, team: [] };
  if (format === "scramble") {
    if (teamSize === 2) return { pct: 100, team: [35, 15] };
    if (teamSize === 3) return { pct: 100, team: [30, 20, 10] };
    return { pct: 100, team: [25, 20, 15, 10] };
  }
  return { pct: 95, team: [] }; // individual stroke play and Stableford
}

/** Strokes a player gets in this competition: course handicap times the allowance, rounded. */
export function playingHandicap(courseHcp: number, pct: number): number {
  return Math.round((courseHcp * pct) / 100);
}

/** Team handicap for a scramble: lowest course handicap times the first %, next lowest the second, and so on. */
export function scrambleHandicap(courseHcps: number[], pcts: number[]): number {
  const sorted = [...courseHcps].sort((a, b) => a - b);
  return Math.round(sorted.reduce((n, ch, i) => n + (ch * (pcts[i] ?? 0)) / 100, 0));
}

/** Match play: the lower player plays off 0, the other gets the difference times the allowance. */
export function matchStrokes(chA: number, chB: number, pct = 100): { a: number; b: number } {
  const diff = Math.round((Math.abs(chA - chB) * pct) / 100);
  return chA <= chB ? { a: 0, b: diff } : { a: diff, b: 0 };
}

export function parsePercents(text: string): number[] | null {
  const nums = text.split(/[\s,/]+/).filter(Boolean).map(Number);
  return nums.length && nums.every((n) => Number.isFinite(n) && n >= 0 && n <= 100) ? nums : null;
}

// ---------- scoring a card ----------

export const stablefordPoints = (strokes: number, par: number, received: number) => Math.max(0, 2 + par + received - strokes);

/** Strokes per hole 1..18; null where not played yet. */
export type Card = (number | null)[];

export type CardResult = {
  thru: number; // holes with a score
  gross: number;
  grossToPar: number;
  net: number;
  netToPar: number;
  points: number; // net Stableford
  grossPoints: number;
  perHole: { gross: Card; net: Card; points: Card; grossPoints: Card };
};

export function scoreCard(card: Card, tee: Hole, playingHcp: number): CardResult {
  const per = { gross: [] as Card, net: [] as Card, points: [] as Card, grossPoints: [] as Card };
  let par = 0;
  for (let h = 0; h < 18; h++) {
    const s = card[h];
    if (s == null || s <= 0) {
      for (const c of Object.values(per)) c.push(null);
      continue;
    }
    const got = strokesOnHole(playingHcp, tee.stroke_index[h]);
    par += tee.par[h];
    per.gross.push(s);
    per.net.push(s - got);
    per.points.push(stablefordPoints(s, tee.par[h], got));
    per.grossPoints.push(stablefordPoints(s, tee.par[h], 0));
  }
  return totals(per, par);
}

function totals(per: CardResult["perHole"], par: number): CardResult {
  const add = (c: Card) => sum(c.filter((x): x is number => x != null));
  const gross = add(per.gross);
  const net = add(per.net);
  return {
    thru: per.gross.filter((x) => x != null).length,
    gross,
    grossToPar: gross - par,
    net,
    netToPar: net - par,
    points: add(per.points),
    grossPoints: add(per.grossPoints),
    perHole: per,
  };
}

/** Fourball better-ball: on each hole the better of the partners' scores counts. */
export function betterBall(cards: CardResult[], tee: Hole): CardResult {
  const per = { gross: [] as Card, net: [] as Card, points: [] as Card, grossPoints: [] as Card };
  let par = 0;
  const best = (k: keyof CardResult["perHole"], h: number, high: boolean) => {
    const v = cards.map((c) => c.perHole[k][h]).filter((x): x is number => x != null);
    return v.length ? (high ? Math.max(...v) : Math.min(...v)) : null;
  };
  for (let h = 0; h < 18; h++) {
    const g = best("gross", h, false);
    if (g != null) par += tee.par[h];
    per.gross.push(g);
    per.net.push(best("net", h, false));
    per.points.push(best("points", h, true));
    per.grossPoints.push(best("grossPoints", h, true));
  }
  return totals(per, par);
}

// ---------- ranking and countback ----------

export type View = "net" | "gross" | "points" | "grossPoints";

export const VIEW_LABEL: Record<View, string> = { net: "Net", gross: "Gross", points: "Points", grossPoints: "Gross points" };

export const viewsFor = (format: Format, scoring: Scoring): View[] =>
  format === "scramble" || scoring === "stroke" ? ["net", "gross"] : ["points", "grossPoints"];

export const lowerIsBetter = (v: View) => v === "net" || v === "gross";

/** The number the leaderboard sorts on: score to par so far for stroke play, points for Stableford. */
export function viewValue(r: CardResult, v: View): number {
  return v === "net" ? r.netToPar : v === "gross" ? r.grossToPar : v === "points" ? r.points : r.grossPoints;
}

/**
 * Countback on full cards: best last 9 (holes 10-18), then last 6, last 3, last hole,
 * then each hole backwards from 17. Negative when a is better.
 */
export function countback(a: Card, b: Card, lowerBetter: boolean): number {
  const part = (c: Card, from: number, to: number) => sum(c.slice(from, to).map((x) => x ?? 0));
  const ranges: [number, number][] = [[9, 18], [12, 18], [15, 18], [17, 18]];
  for (let h = 16; h >= 0; h--) ranges.push([h, h + 1]);
  for (const [f, t] of ranges) {
    const d = part(a, f, t) - part(b, f, t);
    if (d) return lowerBetter ? d : -d;
  }
  return 0;
}

export type Ranked<T> = { item: T; pos: number; tied: boolean };

/** Sort competitors for one view. Players with no score go last. Full-card ties are split by countback. */
export function rank<T>(items: T[], result: (t: T) => CardResult, view: View): Ranked<T>[] {
  const low = lowerIsBetter(view);
  const cmp = (a: T, b: T) => {
    const ra = result(a);
    const rb = result(b);
    if (!ra.thru || !rb.thru) return (ra.thru ? 0 : 1) - (rb.thru ? 0 : 1);
    const d = viewValue(ra, view) - viewValue(rb, view);
    if (d) return low ? d : -d;
    if (ra.thru === 18 && rb.thru === 18) return countback(ra.perHole[view], rb.perHole[view], low);
    return rb.thru - ra.thru; // same score: the one further round shows first, still tied
  };
  const sorted = [...items].sort(cmp);
  const sameSpot = (a: T, b: T) => {
    const ra = result(a);
    const rb = result(b);
    if (!ra.thru || !rb.thru) return false;
    if (viewValue(ra, view) !== viewValue(rb, view)) return false;
    return !(ra.thru === 18 && rb.thru === 18 && countback(ra.perHole[view], rb.perHole[view], low) !== 0);
  };
  const out: Ranked<T>[] = [];
  sorted.forEach((item, i) => {
    const prev = out[i - 1];
    const pos = prev && sameSpot(prev.item, item) ? prev.pos : i + 1;
    out.push({ item, pos, tied: false });
  });
  for (const r of out) r.tied = out.filter((x) => x.pos === r.pos).length > 1;
  return out;
}

/** Handicap strokes as golfers write them: a plus handicap shows as +2. */
export const hcpText = (n: number) => (n < 0 ? `+${-n}` : String(n));

export function toParText(n: number): string {
  return n === 0 ? "E" : n > 0 ? `+${n}` : String(n);
}

// ---------- divisions ----------

export type Division = { name: string; min: number; max: number };

/** "A 0-12, B 13-24" -> divisions. Empty text means no divisions. */
export function parseDivisions(text: string): Division[] | null {
  const parts = text.split(/[,;\n]+/).map((s) => s.trim()).filter(Boolean);
  const out: Division[] = [];
  for (const p of parts) {
    const m = p.match(/^(.+?)\s*:?\s+(-?\d+)\s*(?:-|to)\s*(-?\d+)$/i);
    if (!m) return null;
    const [min, max] = [Number(m[2]), Number(m[3])];
    if (min > max) return null;
    out.push({ name: m[1].trim(), min, max });
  }
  return out.sort((a, b) => a.min - b.min);
}

export const formatDivisions = (d: Division[]) => d.map((x) => `${x.name} ${x.min}-${x.max}`).join(", ");

/** Division for a playing handicap. Anyone outside every band goes to the nearest one. */
export function divisionOf(hcp: number, divs: Division[]): string | null {
  if (!divs.length) return null;
  const hit = divs.find((d) => hcp >= d.min && hcp <= d.max);
  if (hit) return hit.name;
  if (hcp < divs[0].min) return divs[0].name;
  const below = divs.filter((d) => d.max < hcp);
  return (below.at(-1) ?? divs.at(-1)!).name;
}

// ---------- draw and tee times ----------

/** Group sizes that differ by at most one, e.g. 10 players in fourballs -> 4, 3, 3. */
export function groupSizes(n: number, size: number): number[] {
  if (n <= 0) return [];
  const groups = Math.ceil(n / size);
  const base = Math.floor(n / groups);
  const extra = n % groups;
  return Array.from({ length: groups }, (_, i) => base + (i < extra ? 1 : 0));
}

/** Players sorted by handicap (low first) and cut into groups of similar handicaps. */
export function makeGroups<T>(players: T[], hcp: (t: T) => number, size: number): T[][] {
  const sorted = [...players].sort((a, b) => hcp(a) - hcp(b));
  const out: T[][] = [];
  let i = 0;
  for (const n of groupSizes(sorted.length, size)) {
    out.push(sorted.slice(i, i + n));
    i += n;
  }
  return out;
}

/** Balanced teams: deal players out low to high in a snake, so each team has a mix of handicaps. */
export function makeTeams<T>(players: T[], hcp: (t: T) => number, teamSize: number): T[][] {
  const sorted = [...players].sort((a, b) => hcp(a) - hcp(b));
  const count = Math.max(1, Math.ceil(sorted.length / teamSize));
  const teams: T[][] = Array.from({ length: count }, () => []);
  sorted.forEach((p, i) => {
    const lap = Math.floor(i / count);
    const k = i % count;
    teams[lap % 2 === 0 ? k : count - 1 - k].push(p);
  });
  return teams.filter((t) => t.length);
}

const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};
const fromMin = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

/** Start time and hole for each group: one after another from one tee, or all at once on a shotgun. */
export function teeTimes(count: number, start: string, intervalMin: number, shotgun: boolean, startHole = 1) {
  return Array.from({ length: count }, (_, i) =>
    shotgun
      ? { time: start, startHole: (i % 18) + 1 }
      : { time: fromMin(Math.min(toMin(start) + i * intervalMin, 23 * 60 + 59)), startHole },
  );
}

/** The part of the tee sheet a draw takes up. Shotgun starts close the whole course for five hours. */
export function blockSpan(times: string[], intervalMin: number, shotgun: boolean): { start: string; end: string } | null {
  if (!times.length) return null;
  const mins = times.map(toMin);
  const start = Math.min(...mins);
  const end = shotgun ? start + 300 : Math.max(...mins) + intervalMin;
  return { start: fromMin(start), end: fromMin(Math.min(end, 23 * 60 + 59)) };
}

/** Holes in playing order for a group that starts on a given hole. */
export const holeOrder = (startHole: number) => Array.from({ length: 18 }, (_, i) => ((startHole - 1 + i) % 18) + 1);

// ---------- match play knockouts ----------

export type Match = { round: number; slot: number; a: string | null; b: string | null; winner: string | null; result: string | null };

/** Bracket positions of seeds 1..size, so the top seeds meet as late as possible. */
export function seedOrder(size: number): number[] {
  let order = [1];
  while (order.length < size) {
    const n = order.length * 2;
    order = order.flatMap((s) => [s, n + 1 - s]);
  }
  return order;
}

export const roundsFor = (players: number) => Math.max(1, Math.ceil(Math.log2(Math.max(2, players))));

/** Every match of the knockout, with byes for the top seeds already through. ids are in seed order. */
export function buildBracket(ids: string[]): Match[] {
  const rounds = roundsFor(ids.length);
  const size = 2 ** rounds;
  const order = seedOrder(size);
  let matches: Match[] = [];
  for (let r = 1; r <= rounds; r++)
    for (let s = 0; s < size / 2 ** r; s++)
      matches.push({
        round: r,
        slot: s,
        a: r === 1 ? (ids[order[2 * s] - 1] ?? null) : null,
        b: r === 1 ? (ids[order[2 * s + 1] - 1] ?? null) : null,
        winner: null,
        result: null,
      });
  for (const m of matches.filter((x) => x.round === 1 && rounds > 0))
    if ((m.a == null) !== (m.b == null)) matches = advance(matches, 1, m.slot, (m.a ?? m.b)!, "Bye");
  return matches;
}

/** Record a match winner and move them into the next round. Throws if the next match is already decided. */
export function advance(matches: Match[], round: number, slot: number, winner: string, result: string): Match[] {
  const m = matches.find((x) => x.round === round && x.slot === slot);
  if (!m) throw new Error("Match not found.");
  if (winner !== m.a && winner !== m.b) throw new Error("The winner must be one of the two players.");
  const next = matches.find((x) => x.round === round + 1 && x.slot === Math.floor(slot / 2));
  const side = slot % 2 === 0 ? "a" : "b";
  if (next?.winner && m.winner !== winner) throw new Error("The next round match already has a result. Clear that first.");
  return matches.map((x) => {
    if (x === m) return { ...x, winner, result };
    if (x === next) return { ...x, [side]: winner };
    return x;
  });
}

export function roundName(round: number, total: number): string {
  const left = total - round;
  if (left === 0) return "Final";
  if (left === 1) return "Semi-finals";
  if (left === 2) return "Quarter-finals";
  return `Round ${round}`;
}

export const MATCH_RESULTS = ["1 up", "2 up", "2&1", "3&1", "3&2", "4&2", "4&3", "5&3", "5&4", "6&4", "6&5", "7&5", "7&6", "8&6", "8&7", "9&7", "9&8", "10&8", "19th", "20th", "21st", "Conceded"];

// ---------- prizes ----------

export type PrizeKind = "gross" | "net" | "longest_drive" | "nearest_pin";
export const PRIZE_LABEL: Record<PrizeKind, string> = {
  gross: "Best gross",
  net: "Best net",
  longest_drive: "Longest drive",
  nearest_pin: "Nearest the pin",
};

export const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;

export type PrizeIn = { id: string; kind: PrizeKind; division: string | null; place: number };

/**
 * Pick winners for the gross and net prizes. standings(kind, division) gives the finishers in order.
 * A player wins only one main prize: the kind named first takes precedence.
 */
export function awardPrizes(
  prizes: PrizeIn[],
  standings: (kind: "gross" | "net", division: string | null) => string[],
  first: "gross" | "net" = "gross",
): Map<string, string | null> {
  const won = new Set<string>();
  const out = new Map<string, string | null>();
  for (const kind of first === "gross" ? (["gross", "net"] as const) : (["net", "gross"] as const)) {
    const list = prizes.filter((p) => p.kind === kind).sort((a, b) => a.place - b.place);
    const keys = [...new Set(list.map((p) => p.division ?? ""))];
    // Award place by place across divisions, so a 1st prize is never lost to someone's 2nd.
    const queues = new Map(keys.map((k) => [k, standings(kind, k || null)]));
    for (const p of list) {
      const q = queues.get(p.division ?? "")!;
      const pick = q.find((id) => !won.has(id)) ?? null;
      if (pick) won.add(pick);
      out.set(p.id, pick);
    }
  }
  return out;
}

// ---------- the field as competitors (players, or teams in team formats) ----------

export type EntryIn = { id: string; name: string; index: number | null; team_no: number | null; lady?: boolean };
export type CompIn = { format: Format; scoring: Scoring; allowance: number; team_allowances: number[]; divisions: Division[] };
export type TeeIn = Hole & { rating: number; slope: number };

export type Competitor = {
  id: string; // the entry, or the first entry of a team
  name: string;
  entryIds: string[];
  hcp: number; // playing handicap (team handicap for a scramble)
  hcps: Record<string, number>; // each player's playing handicap
  noIndex: boolean; // someone has no handicap yet (plays off 0 until staff set one)
  division: string | null;
  result: CardResult;
};

export const indexOf = (e: { declared_index: number | string | null; index_override: number | string | null }) =>
  e.index_override != null ? Number(e.index_override) : e.declared_index != null ? Number(e.declared_index) : null;

const courseHcp = (index: number | null, tee: TeeIn, lady?: boolean) => (index == null ? 0 : courseHandicap(index, forPlayer(tee as TeeSet, lady)));

/** Work out every competitor's handicap and card. cards holds each entry's strokes (a scramble's on every team member). */
export function competitors(comp: CompIn, tee: TeeIn, entries: EntryIn[], cards: Map<string, Card>): Competitor[] {
  const empty: Card = Array(18).fill(null);
  const ch = (e: EntryIn) => courseHcp(e.index, tee, e.lady);
  if (comp.format === "individual" || comp.format === "matchplay") {
    return entries.map((e) => {
      const hcp = playingHandicap(ch(e), comp.allowance);
      return {
        id: e.id,
        name: e.name,
        entryIds: [e.id],
        hcp,
        hcps: { [e.id]: hcp },
        noIndex: e.index == null,
        division: divisionOf(hcp, comp.divisions),
        result: scoreCard(cards.get(e.id) ?? empty, tee, hcp),
      };
    });
  }
  const teams = new Map<number, EntryIn[]>();
  const loose: EntryIn[] = [];
  for (const e of entries) (e.team_no == null ? loose : (teams.get(e.team_no) ?? teams.set(e.team_no, []).get(e.team_no)!)).push(e);
  const list = [...[...teams].sort((a, b) => a[0] - b[0]).map(([, t]) => t), ...loose.map((e) => [e])];
  return list.map((team) => {
    const name = team.map((e) => e.name).join(" & ");
    const noIndex = team.some((e) => e.index == null);
    if (comp.format === "scramble") {
      const hcp = scrambleHandicap(team.map(ch), comp.team_allowances);
      return {
        id: team[0].id,
        name,
        entryIds: team.map((e) => e.id),
        hcp,
        hcps: Object.fromEntries(team.map((e) => [e.id, hcp])),
        noIndex,
        division: null,
        result: scoreCard(cards.get(team[0].id) ?? empty, tee, hcp),
      };
    }
    const hcps = Object.fromEntries(team.map((e) => [e.id, playingHandicap(ch(e), comp.allowance)]));
    return {
      id: team[0].id,
      name,
      entryIds: team.map((e) => e.id),
      hcp: Math.min(...Object.values(hcps)),
      hcps,
      noIndex,
      division: null,
      result: betterBall(team.map((e) => scoreCard(cards.get(e.id) ?? empty, tee, hcps[e.id])), tee),
    };
  });
}

/** One leaderboard: a view (net, gross, points...) for one division, or the whole field. */
export function leaderboard(list: Competitor[], view: View, division: string | null = null) {
  return rank(division ? list.filter((c) => c.division === division) : list, (c) => c.result, view);
}

/** Finishers in order for prize picking: net prizes use net (or points), gross use gross (or gross points). */
export function prizeStandings(list: Competitor[], comp: CompIn, kind: "gross" | "net", division: string | null): string[] {
  const [main, gross] = viewsFor(comp.format, comp.scoring);
  return leaderboard(list.filter((c) => c.result.thru === 18), kind === "net" ? main : gross, division).map((r) => r.item.id);
}
