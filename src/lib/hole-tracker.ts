// Which hole the player is on, worked out from where the phone is, how long since it last looked and the order the
// holes are played. Nothing here needs a score: a player who keeps no score is followed from hole to hole just the
// same. Pure and unit tested (tests/hole-tracker.test.ts walks whole rounds over a real course).
//
// Why it is more than "the nearest hole": fairways lie side by side, a ball often finishes on the next one, and on a
// course of nine fairways played twice (Pilikula) a front-nine hole and its back-nine twin share a tee and a line.
// So the hole only changes on good evidence, and where two holes fit equally the order of play decides.

import { distanceToHole, greenMiddle, haversine, ON_TEE_METRES, type HoleMap, type LatLng } from "./course";

/** The hole being played, as this phone last knew it. Kept on the phone for the day. */
export type Track = {
  hole: number;
  /** When the player came onto this hole (ms). */
  since: number;
  /** The last time the phone had a good position (ms), and where that was. */
  seen: number;
  spot: LatLng | null;
  /** How far from this hole's green the player was when they came onto it, in metres (null: unknown). */
  from: number | null;
  /** The closest the player has been seen to this hole's green, in metres (null: not seen on it yet). */
  near: number | null;
  /** How far from this hole's green they were at the last look (null: not seen on it yet). */
  at: number | null;
  /**
   * False while the hole is only a guess from where the phone first found the player (beside a green on the way to
   * the first tee, say). A guess gives way to any tee the player then stands on.
   */
  sure: boolean;
  /** The hole before this one that the player was surely on, when this one is a guess. */
  last: number | null;
  /** A tee, not the next hole's, that the player has been seen standing on: twice, and they have skipped to it. */
  maybe: { hole: number; t: number } | null;
};

/** Standing on a tee box: this close to its marker. */
export const TEE_ARRIVE_METRES = 22;
/** How far off a hole's line of play still counts as being on that hole. */
export const ON_LINE_METRES = 60;
/** How much nearer another hole's line must be than the current hole's before it can take over on time alone. */
export const CLEARLY_METRES = 20;
/** Two holes whose lines are this close to each other at the player can't be told apart by position. */
export const SAME_LINE_METRES = 15;
/** Seen this much further from the green than the closest they had been: they have walked off the hole. */
export const LEFT_GREEN_METRES = 40;
/** Seen this much nearer the green than where they came on: they really are playing this hole. */
export const PLAYING_METRES = 60;
/** Less than this from where the phone last saw them: they have not played anything in between. */
export const MOVED_METRES = 30;
/** A hole at an easy pace, for guessing how far round a player is after the phone has been away. */
export const HOLE_MINUTES = 14;
/** The quickest a hole is played, for how many holes can have gone by unseen. */
export const QUICK_HOLE_MINUTES = 9;
/** With the phone away this long the player has surely moved on (a nine takes about two hours). */
export const NINE_LATER_MINUTES = 100;
/** Standing on a tee out of turn for this long (seconds): the player has skipped to that hole. */
export const SKIP_SECONDS = 40;
/** Or seen on that tee and, this many minutes later, down its fairway. */
export const SKIP_WALK_MINUTES = 4;
/**
 * A first look this close to a green is no guide to the hole: clubhouses, practice greens and the next tee all
 * stand beside greens, and nobody needs a yardage from there. The phone waits for a tee or a fairway.
 */
export const BY_GREEN_METRES = 60;
/** With the phone away this long (a morning round, then lunch), a tee the player stands on starts the day afresh. */
export const STALE_MINUTES = 180;
/** This close to the middle of a green: standing on it. */
export const ON_GREEN_METRES = 12;
/** Seen this close to the middle of the green: the player has reached it. */
export const AT_GREEN_METRES = 25;
/** Then seen this much further from it: they have stepped off the green. */
export const OFF_GREEN_METRES = 20;

const teeDistance = (h: HoleMap, p: LatLng) => h.tees.reduce((d, t) => Math.min(d, haversine(t, p)), Infinity);

/** A hole's length along its line of play: first tee, any dogleg corners, middle of the green. */
export function holeLength(h: HoleMap): number {
  const g = greenMiddle(h);
  const t = h.tees[0];
  if (!g || !t) return 0;
  const corners = h.hazards.filter((z) => z.type === "dogleg").sort((a, b) => haversine(b, g) - haversine(a, g));
  const path: LatLng[] = [t, ...corners, g];
  return path.slice(1).reduce((n, q, i) => n + haversine(path[i], q), 0);
}

/**
 * The least time, in minutes, between a look at the phone `metres` from a green and a look from the next hole's
 * fairway: the walk in, putting out, the walk to the next tee, the tee shot and the walk to it. A ball that has
 * strayed onto another fairway is looked at sooner than this, which is how the two are told apart.
 */
export const leastMinutes = (metres: number | null) => (metres ?? 300) / 80 + 5;

/** The holes of the round with a map, as { hole, how far the player is from its line }. */
function lines(holes: HoleMap[], order: number[], p: LatLng) {
  return holes.filter((h) => order.includes(h.hole) && greenMiddle(h)).map((h) => ({ h, hole: h.hole, d: distanceToHole(h, p) }));
}

/** The best fit of a list of { hole, d }: the nearest, and where others are as near, the one `rank` puts first. */
function pick<T extends { hole: number; d: number }>(list: T[], rank: (hole: number) => number): T | null {
  if (!list.length) return null;
  const best = Math.min(...list.map((x) => x.d));
  return list.filter((x) => x.d <= best + SAME_LINE_METRES).sort((a, b) => rank(a.hole) - rank(b.hole))[0];
}

/** How many holes on from `from` a hole is in the order of play; going round again when `loop`, else never back. */
function stepsOn(order: number[], from: number, hole: number, loop: boolean): number {
  const i = order.indexOf(hole);
  const at = order.indexOf(from);
  if (i < 0 || at < 0) return Infinity;
  if (i > at) return i - at;
  return loop ? i - at + order.length : Infinity;
}

/**
 * Where a player is when the phone knows nothing yet: the hole whose tee they are standing on, else the hole whose
 * line of play they are on (but not beside its green: see BY_GREEN_METRES). Where two holes fit (a shared tee or
 * fairway), the one played first, or the one that comes soonest after `after`. Null when the player is not on
 * any hole (the clubhouse, the car park).
 */
export function findHole(holes: HoleMap[], order: number[], p: LatLng, after: number | null = null, loop = false): number | null {
  return locate(holes, order, p, after, loop)?.hole ?? null;
}

function locate(holes: HoleMap[], order: number[], p: LatLng, after: number | null, loop: boolean) {
  const all = lines(holes, order, p);
  const rank = (hole: number) => (after != null && order.includes(after) ? stepsOn(order, after, hole, loop) : order.indexOf(hole));
  const onTee = pick(all.map((x) => ({ hole: x.hole, d: teeDistance(x.h, p) })).filter((x) => x.d <= ON_TEE_METRES), rank);
  if (onTee) return { hole: onTee.hole, tee: true };
  const onLine = pick(
    all.filter((x) => x.d <= ON_LINE_METRES && haversine(p, greenMiddle(x.h)!) > BY_GREEN_METRES),
    rank,
  );
  return onLine ? { hole: onLine.hole, tee: false } : null;
}

/** A player coming onto a hole now. `sure` is false for a guess from position alone. */
export function startTrack(holes: HoleMap[], hole: number, p: LatLng | null, now: number, sure = true, last: number | null = null): Track {
  const h = holes.find((x) => x.hole === hole);
  const g = h ? greenMiddle(h) : null;
  const d = p && g ? haversine(p, g) : null;
  return { hole, since: now, seen: now, spot: p && { lat: p.lat, lng: p.lng }, from: d, near: d, at: d, sure, last, maybe: null };
}

/**
 * Does the player look to be on this hole? Used when they turn to a hole themselves: standing on it, the hole
 * becomes the one being played (distances from where they stand); looking ahead from another fairway, it doesn't.
 */
export function looksOn(holes: HoleMap[], hole: number, current: number | null, p: LatLng): boolean {
  const h = holes.find((x) => x.hole === hole);
  if (!h) return false;
  if (teeDistance(h, p) <= ON_TEE_METRES) return true;
  const d = distanceToHole(h, p);
  if (d > ON_LINE_METRES) return false;
  const cur = current == null ? null : holes.find((x) => x.hole === current);
  return !cur || cur.hole === hole || d <= distanceToHole(cur, p) + 10;
}

/**
 * The hole being played after a new position from the phone.
 *
 * `order` is the holes in the order they are played; `loop` says the round goes round again after the last (a player
 * just using the distances, with no card). The hole changes when the player:
 *  1. stands on the next hole's tee;
 *  2. is on the next hole's line of play, having been seen walking away from this hole's green;
 *  3. is clearly on a later hole's line of play after the phone has been away long enough to have got there (a ball
 *     on the wrong fairway is looked at sooner, and from where it was last seen nobody has finished a hole);
 *  4. is on the same fairway a nine later (the back-nine twin);
 *  5. stands for a while on a tee out of turn (they have skipped to that hole).
 * Where several holes fit, the one that best matches how long the phone has been away. Otherwise the hole stays: a
 * player on a neighbouring fairway is still playing their own hole. A hole that was only a first guess gives way to
 * any tee the player stands on, and to wherever they are once they leave it.
 */
export function followHole(holes: HoleMap[], order: number[], prev: Track | null, p: LatLng, now: number, loop = false): Track | null {
  const byNo = (n: number) => holes.find((x) => x.hole === n);
  const T = prev && order.includes(prev.hole) ? byNo(prev.hole) : undefined;
  const gT = T ? greenMiddle(T) : null;
  /** Found afresh: on a tee is sure, on a fairway is a guess. */
  const afresh = (after: number | null): Track | null => {
    const at = locate(holes, order, p, after, loop);
    return at ? startTrack(holes, at.hole, p, now, at.tee, at.tee ? null : after) : null;
  };
  if (!prev || !T || !gT) return afresh(prev?.last ?? null);

  const toGreen = haversine(p, gT);
  const dT = distanceToHole(T, p);
  const own = teeDistance(T, p);
  const gap = Math.max(0, now - prev.seen) / 60000;
  // Hours later (an earlier round today), standing on a tee: a new start, on the hole that tee is played first.
  if (gap >= STALE_MINUTES) {
    const at = locate(holes, order, p, null, loop);
    if (at?.tee) return startTrack(holes, at.hole, p, now);
  }
  const moved = prev.spot ? haversine(prev.spot, p) : Infinity;
  /** Walked off this green: further from it than the closest they had been. */
  const left = prev.near != null && toGreen > prev.near + LEFT_GREEN_METRES;
  /** Seen on this green... */
  const atGreen = prev.near != null && prev.near <= AT_GREEN_METRES;
  /** ...and now stepping off it. */
  const off = atGreen && toGreen > prev.near! + OFF_GREEN_METRES;
  /** The phone has been away long enough, and the player far enough, to have finished this hole unseen. */
  const away = gap >= leastMinutes(prev.at) && moved >= MOVED_METRES;
  /** Seen coming down this hole: they really are (or were) playing it. */
  const playing = prev.sure || (prev.from != null && prev.near != null && prev.from - Math.min(prev.near, toGreen) >= PLAYING_METRES);
  const on = (hole: number) => stepsOn(order, T.hole, hole, loop);
  const stay: Track = {
    ...prev,
    seen: now,
    spot: { lat: p.lat, lng: p.lng },
    at: toGreen,
    near: prev.near == null ? toGreen : Math.min(prev.near, toGreen),
    maybe: prev.maybe && now - prev.maybe.t <= 15 * 60000 ? prev.maybe : null,
  };

  const after = playing ? T.hole : prev.last;
  const soonest = (hole: number) => (after != null && order.includes(after) ? stepsOn(order, after, hole, loop) : order.indexOf(hole));
  const N = holes.find((h) => on(h.hole) === 1);
  /** The tees of other holes the player is standing on (and not just beside this hole's green). */
  const tees = lines(holes, order, p)
    .filter((x) => x.hole !== T.hole)
    .map((x) => ({ hole: x.hole, d: teeDistance(x.h, p) }))
    .filter((x) => x.d <= TEE_ARRIVE_METRES && x.d + 8 < toGreen);

  // 1. On the next hole's tee, and no longer beside this hole's green. Where the next tee sits beside this hole's own
  //    tee (Pilikula's 15th and 16th), only once this hole has been played, and only when clearly nearer the next.
  const next = playing && N ? tees.find((x) => x.hole === N.hole) : undefined;
  if (next) {
    const played = (prev.near != null && prev.near <= holeLength(T) / 2) || gap >= leastMinutes(prev.at);
    if (own > 40 || (played && next.d + 5 < own)) return startTrack(holes, next.hole, p, now, true, T.hole);
  }

  // A first guess gives way to any tee the player stands on, to another hole's green they are seen putting on (the
  // back-nine twin shares the fairway but has its own green), and is dropped once they are off its hole.
  if (!prev.sure) {
    const tee = own > 40 ? pick(tees, soonest) : null;
    if (tee) return startTrack(holes, tee.hole, p, now, true, after);
    const green = pick(
      lines(holes, order, p)
        .filter((x) => x.hole !== T.hole)
        .map((x) => ({ hole: x.hole, d: haversine(p, greenMiddle(x.h)!) }))
        .filter((x) => x.d <= ON_GREEN_METRES && toGreen >= x.d + 15),
      soonest,
    );
    if (green) return startTrack(holes, green.hole, p, now, true, prev.last);
    if (!playing && dT > ON_LINE_METRES) return afresh(prev.last) ?? stay;
  }

  // 5. A tee out of turn, away from this hole: once is a walk past it, twice is a player who has skipped to it.
  if (prev.sure && dT > ON_LINE_METRES) {
    const tee = pick(
      tees.filter((x) => x.hole !== N?.hole && x.d <= TEE_ARRIVE_METRES - 6),
      soonest,
    );
    if (tee) {
      if (stay.maybe?.hole === tee.hole && now - stay.maybe.t >= SKIP_SECONDS * 1000) return startTrack(holes, tee.hole, p, now, true, T.hole);
      if (stay.maybe?.hole !== tee.hole) stay.maybe = { hole: tee.hole, t: now };
    }
  }

  const others = lines(holes, order, p).filter((x) => x.hole !== T.hole && x.d <= ON_LINE_METRES);
  if (others.length) {
    // ...or seen on that tee and, some minutes later (longer than the walk between any green and tee), well down
    // its fairway.
    const skipped = stay.maybe
      ? others.find((x) => x.hole === stay.maybe!.hole && x.d + CLEARLY_METRES < dT && dT > ON_LINE_METRES && teeDistance(x.h, p) >= ON_LINE_METRES)
      : null;
    if (skipped && now - stay.maybe!.t >= SKIP_WALK_MINUTES * 60000) return startTrack(holes, skipped.hole, p, now, true, T.hole);

    // Against how far round the player should be by now: among holes that share a line, the best match wins.
    const expected = gap / HOLE_MINUTES;
    const cost = (hole: number) => Math.abs(on(hole) - expected);
    // Could the player be on that hole already? The next one once they have walked off this green or had time to
    // finish; each hole further on needs the time to play one more. Walking from a green to a far tee crosses other
    // holes: those are not ones the player can have reached.
    const reachable = (hole: number) => {
      const k = on(hole);
      if (k === 1) return left || away || off;
      return Number.isFinite(k) && moved >= MOVED_METRES && gap >= leastMinutes(prev.at) + (k - 1) * QUICK_HOLE_MINUTES;
    };
    // How surely on the other hole's line. Seen at this green and then well away from it, this hole is finished: on
    // the other's line is enough. Seen walking away from the green, the other need only be as near; just stepping off
    // it, a little nearer. On time alone (a ball on the wrong fairway looks the same), clearly nearer.
    const close = (x: { d: number }) => {
      if (atGreen && left) return true;
      if (left) return x.d <= dT + (away ? SAME_LINE_METRES : 0);
      if (off) return x.d + 10 < dT;
      return x.d + CLEARLY_METRES < dT;
    };
    const B = pick(
      others.filter((x) => reachable(x.hole) && close(x)),
      cost,
    );
    if (B) return startTrack(holes, B.hole, p, now, on(B.hole) === 1, playing ? T.hole : prev.last);
    // 4. A hole sharing this one's line (the back-nine twin), when the phone has been away for a nine or more.
    const twin = gap >= NINE_LATER_MINUTES ? pick(others, cost) : null;
    if (twin && cost(twin.hole) + 1 < expected) return startTrack(holes, twin.hole, p, now, false, T.hole);
  }
  return stay;
}
