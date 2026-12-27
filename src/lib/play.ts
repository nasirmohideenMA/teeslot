// A round being played on the phone: how it was set up and the order holes come in. Pure, unit tested.
// The card lives in the phone's storage until it is sent; nothing here touches the server.

export type Person = { id: string; name: string };

/** What the player chose on the Play screen. */
export type PlaySetup = {
  tee: string; // tee set id
  holes: 9 | 18;
  nine: 1 | 10; // for 9 holes: front (1) or back (10)
  start: number; // first hole played, any hole 1 to 18
  straight?: boolean; // holes run on by number from the start (shotgun), not round the starting nine first
  players: Person[]; // the others in the group (members), in the order chosen
  bookingId?: string;
};

/**
 * The phone's card. Strokes and putts are kept per hole number, for the player only for now;
 * `others` is where partners' strokes go if the club later lets one player score the group.
 */
export type PlayCard = {
  date: string;
  scores: Record<string, number>;
  putts?: Record<string, number>;
  setup?: PlaySetup;
  others?: Record<string, Record<string, number>>;
};

/**
 * Holes in the order they're played. Normally round the nine from the starting hole, then the other
 * nine (at Pilikula a start on hole 3 plays 3-9, 1, 2, then 10-18), so the turn is after a full front
 * or back nine. A `straight` round (competitions, or a start that isn't one of the club's starting
 * tees) runs on by number: a start on 7 plays 7-18, then 1-6.
 */
export function playOrder(s: Pick<PlaySetup, "holes" | "nine" | "start" | "straight">): number[] {
  const round = (first: number, start: number) => {
    const holes = Array.from({ length: 9 }, (_, i) => first + i);
    const at = holes.indexOf(start);
    return at <= 0 ? holes : [...holes.slice(at), ...holes.slice(0, at)];
  };
  if (s.holes !== 18) return round(s.nine, s.start);
  if (s.straight) {
    const from = Number.isInteger(s.start) && s.start >= 1 && s.start <= 18 ? s.start : 1;
    return Array.from({ length: 18 }, (_, i) => ((from - 1 + i) % 18) + 1);
  }
  return s.start >= 10 ? [...round(10, s.start), ...round(1, 1)] : [...round(1, s.start), ...round(10, 10)];
}

/** Does this start run straight on by number? Competitions always do; other rounds unless it's one of the club's starting tees. */
export function startsStraight(start: number, startTees: string[], competition: boolean): boolean {
  if (competition) return true;
  const tees = startTees.map(Number);
  return !(start === 1 || start === 10 || tees.includes(start));
}

/** The hole after this one in the round, or null after the last. */
export function nextInRound(s: PlaySetup, hole: number): number | null {
  const order = playOrder(s);
  const i = order.indexOf(hole);
  return i >= 0 && i < order.length - 1 ? order[i + 1] : null;
}

export const isLastHole = (s: PlaySetup, hole: number) => {
  const o = playOrder(s);
  return o[o.length - 1] === hole;
};

/** Starting holes to offer: every hole of the round (any hole 1 to 18, or the holes of the nine). */
export function startChoices(holes: 9 | 18, nine: 1 | 10): number[] {
  return holes === 18 ? Array.from({ length: 18 }, (_, i) => i + 1) : Array.from({ length: 9 }, (_, i) => nine + i);
}

/** Running score: strokes so far, par for those holes, and how many holes are in. */
export function running(card: Pick<PlayCard, "scores">, par: number[] | null) {
  const holes = Object.keys(card.scores).map(Number).filter((h) => card.scores[h] >= 1);
  const strokes = holes.reduce((n, h) => n + card.scores[h], 0);
  const parSoFar = par ? holes.reduce((n, h) => n + (par[h - 1] ?? 0), 0) : null;
  return { thru: holes.length, strokes, toPar: parSoFar == null ? null : strokes - parSoFar };
}

export const toParText = (n: number | null) => (n == null ? "" : n === 0 ? "E" : n > 0 ? `+${n}` : String(n));

/** Is every hole of the round in? Old cards (no setup) finish on the front 9, back 9 or all 18. */
export function cardComplete(card: PlayCard): { holes: 9 | 18; start: 1 | 10 } | null {
  const has = (h: number) => Number(card.scores[h]) >= 1;
  if (card.setup) {
    const ok = playOrder(card.setup).every(has);
    return ok ? { holes: card.setup.holes, start: card.setup.holes === 18 ? 1 : card.setup.nine } : null;
  }
  const front = Array.from({ length: 9 }, (_, i) => i + 1).every(has);
  const back = Array.from({ length: 9 }, (_, i) => i + 10).every(has);
  if (front && back) return { holes: 18, start: 1 };
  if (front) return { holes: 9, start: 1 };
  if (back) return { holes: 9, start: 10 };
  return null;
}

/** Putts for the holes of a round in hole order, only when every hole has them. */
export function puttsFor(card: PlayCard, holes: 9 | 18, start: 1 | 10): number[] | null {
  const first = holes === 18 ? 1 : start;
  const list = Array.from({ length: holes }, (_, i) => card.putts?.[first + i]);
  return list.every((p) => p != null && p >= 0) ? (list as number[]) : null;
}

/** Handicap trend from the index after each round, oldest first: "down" means getting better. */
export function trend(indexes: (number | null)[]): "up" | "down" | "same" | null {
  const known = indexes.filter((i): i is number => i != null);
  if (known.length < 2) return null;
  const now = known[known.length - 1];
  const before = known[Math.max(0, known.length - 6)]; // compared with about five rounds ago
  return now < before ? "down" : now > before ? "up" : "same";
}

// ---------- the shared group card ----------

/** One person's entry for a player on a hole. */
export type Entry = { by: string; strokes: number; putts: number | null; at: string; assumed?: boolean };

/** What the card shows for a player on a hole: agreed strokes, or a flag when two people entered different numbers. */
export type HoleScore =
  | { state: "empty" }
  | { state: "ok"; strokes: number; putts: number | null }
  | { state: "flagged"; options: { strokes: number; by: string[] }[] };

export function resolveHole(all: Entry[]): HoleScore {
  // Scores someone left at par without touching only count when nobody entered a real one.
  const real = all.filter((e) => !e.assumed);
  const entries = real.length ? real : all;
  if (!entries.length) return { state: "empty" };
  const distinct = [...new Set(entries.map((e) => e.strokes))];
  if (distinct.length > 1)
    return {
      state: "flagged",
      options: distinct.sort((a, b) => a - b).map((s) => ({ strokes: s, by: entries.filter((e) => e.strokes === s).map((e) => e.by) })),
    };
  // Same strokes: the latest putts entered win.
  const latest = [...entries].sort((a, b) => b.at.localeCompare(a.at))[0];
  return { state: "ok", strokes: distinct[0], putts: latest.putts ?? entries.find((e) => e.putts != null)?.putts ?? null };
}

/** The holes a player has to score: all of the round, or from the hole they joined on, up to the hole they left after. */
export function holesFor(order: number[], fromHole?: number | null, toHole?: number | null): number[] {
  const at = fromHole == null ? 0 : order.indexOf(fromHole);
  if (at < 0) return []; // joined after the holes the round ended on
  const end = toHole == null ? order.length : order.indexOf(toHole) + 1;
  return order.slice(at, end <= 0 ? order.length : end);
}

/** The last hole a player has an agreed score on, in the order played (for leaving part way). */
export function lastScored(order: number[], holes: Record<number, HoleScore>): number | null {
  const done = order.filter((h) => holes[h]?.state === "ok");
  return done.length ? done[done.length - 1] : null;
}

/** Holes kept when a round is closed early (left, or overnight): the agreed ones, and the handicap round they make. */
export function closedRound(order: number[], p: { fromHole?: number | null; toHole?: number | null; holes: Record<number, HoleScore> }) {
  const played = holesFor(order, p.fromHole, p.toHole).filter((h) => p.holes[h]?.state === "ok");
  return { played, kind: roundFor(played) };
}

/**
 * The hole a player is on now, for the hole map: the one after the last hole the group has any score on (scores can
 * be entered by anyone in the group), or the first hole of the round when nothing is scored yet. Null when there is
 * no round going, or every hole has a score.
 */
export function holeInPlay(
  card: { status: string; order: number[]; players: { memberId: string | null; fromHole: number | null; holes: Record<number, HoleScore> }[] } | null | undefined,
  memberId: string,
): number | null {
  if (!card || card.status !== "playing" || !card.order.length) return null;
  const me = card.players.find((p) => p.memberId === memberId);
  const order = holesFor(card.order, me?.fromHole ?? null);
  if (!order.length) return null;
  const scored = (h: number) => card.players.some((p) => p.holes[h] && p.holes[h].state !== "empty");
  let last = -1;
  order.forEach((h, i) => {
    if (scored(h)) last = i;
  });
  return last + 1 < order.length ? order[last + 1] : null;
}

/**
 * The hole the Add score button is for. Usually the hole on screen; but the screen follows the player, and most
 * people score a hole on the next tee, so when the hole on screen has no score yet and the one before it has none
 * either, it is the one before.
 */
export function scoreTarget(order: number[], hole: number, scored: (hole: number) => boolean): number {
  const i = order.indexOf(hole);
  if (i <= 0 || scored(hole)) return hole;
  return scored(order[i - 1]) ? hole : order[i - 1];
}

/** A hole still holding up the finish: someone has no score on it, or two different scores. */
export type Gap = { hole: number; playerId?: string; name?: string; kind: "missing" | "flagged" };

/**
 * The card is ready to finish when every member has an agreed score on every hole they played
 * (from the hole they joined on, for someone who joined part way round).
 * Guests' scores don't count, so a gap on a guest's line doesn't hold the round up.
 * `gaps` lists what is left, in the order the holes are played.
 */
export function groupReady(
  order: number[],
  players: { id?: string; name?: string; memberId?: string | null; fromHole?: number | null; toHole?: number | null; holes: Record<number, HoleScore> }[],
) {
  let flagged = 0;
  let missing = 0;
  const gaps: Gap[] = [];
  const mine = players.map((p) => holesFor(order, p.fromHole, p.toHole));
  for (const h of order)
    players.forEach((p, i) => {
      if (p.memberId === null) return; // a guest
      if (!mine[i].includes(h)) return; // before they joined
      const s = p.holes[h]?.state ?? "empty";
      if (s === "ok") return;
      if (s === "flagged") flagged++;
      else missing++;
      gaps.push({ hole: h, playerId: p.id, name: p.name, kind: s === "flagged" ? "flagged" : "missing" });
    });
  return { ready: flagged === 0 && missing === 0, flagged, missing, gaps };
}

/**
 * The handicap round a player's holes make: all 18, else a full front or back nine (WHS 9-hole score).
 * Anything less (joined late, or finished after nine holes that aren't the front or back nine) shows
 * on the card but doesn't count.
 */
export function roundFor(played: number[]): { holes: 9 | 18; start: 1 | 10 } | null {
  const has = (from: number) => Array.from({ length: 9 }, (_, i) => from + i).every((h) => played.includes(h));
  if (has(1) && has(10)) return { holes: 18, start: 1 };
  if (has(1)) return { holes: 9, start: 1 };
  if (has(10)) return { holes: 9, start: 10 };
  return null;
}

/**
 * Does this card ask "play on or finish after 9?" Only an 18-hole round that isn't a competition,
 * and only when its first nine is a full front or back nine (so finishing there makes a 9-hole score).
 */
export function asksAtTurn(card: { holes: number; order: number[]; competition?: boolean }) {
  if (card.holes !== 18 || card.competition || card.order.length < 18) return false;
  const nine = [...card.order.slice(0, 9)].sort((a, b) => a - b);
  return nine[0] === 1 || nine[0] === 10 ? nine.every((h, i) => h === nine[0] + i) : false;
}

/**
 * An 18-hole card at the turn: nine holes played and every player's scores in for them,
 * and nobody has said yet whether to play on or finish.
 */
export function atTurn(card: {
  holes: number;
  order: number[];
  competition?: boolean;
  endedAfter: number | null;
  turnAnswered: boolean;
  players: { memberId?: string | null; holes: Record<number, HoleScore>; fromHole?: number | null; toHole?: number | null }[];
}) {
  if (!asksAtTurn(card) || card.endedAfter || card.turnAnswered) return false;
  const nine = card.order.slice(0, 9);
  return card.players.every((p) => p.memberId === null || holesFor(card.order, p.fromHole, p.toHole).filter((h) => nine.includes(h)).every((h) => p.holes[h]?.state === "ok"));
}

/** Who confirms a member's round from a group card: any other member in the group; none means the secretary. */
export function confirmerFor(memberId: string, groupMembers: string[], scorer: string | null): string | null {
  if (scorer && scorer !== memberId && groupMembers.includes(scorer)) return scorer;
  return groupMembers.find((m) => m !== memberId) ?? null;
}

/** For "Carry on playing": the next hole without everyone's score, and my running score. */
export function carryOn(
  card: { order: number[]; players: { memberId: string | null; holes: Record<number, HoleScore>; fromHole?: number | null; toHole?: number | null }[] },
  memberId: string,
  par: number[] | null,
) {
  const next =
    card.order.find((h) => card.players.some((p) => holesFor(card.order, p.fromHole, p.toHole).includes(h) && (p.holes[h]?.state ?? "empty") !== "ok")) ??
    card.order[card.order.length - 1];
  const me = card.players.find((p) => p.memberId === memberId);
  const scores: Record<string, number> = {};
  for (const h of card.order) {
    const s = me?.holes[h];
    if (s?.state === "ok") scores[h] = s.strokes;
  }
  return { next, ...running({ scores }, par) };
}
