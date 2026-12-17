// Playing points: where to aim each shot on a par 4 or par 5, worked out from the player's own bag. Pure functions.
import { along, clubFromBag, windEffect, greenMiddle, haversine, playsLike, type BagClub, type HeightGrid, type HoleMap, type LatLng, type Wind } from "./course";

const YD = 0.9144;
/** A dogleg marker counts as "still ahead" when it is at least this much nearer the green than the player. */
const AHEAD_METRES = 15;

export type PlanShot = {
  /** Where this shot finishes: a playing point, or the middle of the green for the last one. */
  to: LatLng;
  metres: number;
  plays: { metres: number; rise: number; wind: number; air: number } | null;
  club: string | null;
  /** Straight-line distance left to the middle of the green from `to` (0 for the green). */
  left: number;
  green: boolean;
};

export type Plan = { points: LatLng[]; shots: PlanShot[]; custom: boolean };

/** The line of play from where the player stands: through any dogleg markers still ahead, to the middle of the green. */
export function playLine(hole: HoleMap, origin: LatLng): LatLng[] | null {
  const mid = greenMiddle(hole);
  if (!mid) return null;
  const toGreen = haversine(origin, mid);
  const corners = hole.hazards
    .filter((z) => z.type === "dogleg" && haversine(z, mid) < toGreen - AHEAD_METRES)
    .sort((a, b) => haversine(b, mid) - haversine(a, mid))
    .map((z) => ({ lat: z.lat, lng: z.lng }));
  return [origin, ...corners, mid];
}

export function lineLength(line: LatLng[]): number {
  let d = 0;
  for (let i = 1; i < line.length; i++) d += haversine(line[i - 1], line[i]);
  return d;
}

/** The point `metres` along a line (the end of the line if it is shorter). */
export function pointOnLine(line: LatLng[], metres: number): LatLng {
  let left = metres;
  for (let i = 1; i < line.length; i++) {
    const seg = haversine(line[i - 1], line[i]);
    if (left <= seg) return along(line[i - 1], line[i], left);
    left -= seg;
  }
  return { ...line[line.length - 1] };
}

const isWood = (n: string) => n === "Driver" || n === "Mini driver";

/**
 * Where to aim on the way to the green: par 5 up to two points, par 4 one, par 3 none. Each point is a full shot with
 * the longest suitable club in the bag (driver only off the tee), stopping as soon as the green is in reach.
 */
export function autoPoints(par: number, line: LatLng[], bag: BagClub[], fromTee: boolean, wind?: Wind | null): LatLng[] {
  const clubs = bag.filter((c) => c.inBag && c.name !== "Putter" && c.yards > 0).sort((a, b) => b.yards - a.yards);
  if (!clubs.length) return [];
  const fairway = clubs.filter((c) => !isWood(c.name));
  // A full shot goes less far into the wind and further with it (the same rule as plays-like, along the hole).
  const windFactor = (m: number) => m - windEffect(m, line[0], line[line.length - 1], wind);
  const longest = (first: boolean) => windFactor(((first && fromTee) || !fairway.length ? clubs[0] : fairway[0]).yards * YD);
  const max = Math.max(0, Math.min(2, par - 3));
  const total = lineLength(line);
  const points: LatLng[] = [];
  let done = 0;
  // A lay-up should leave a full shot with the shortest club (at least 50 yd), not an awkward half shot.
  const HALF = 50 * YD;
  const wedge = Math.max(HALF, clubs[clubs.length - 1].yards * YD);
  for (let i = 0; i < max; i++) {
    const carry = longest(i === 0);
    if (total - done <= carry) break; // the green is in reach from here
    const leftAfter = total - done - carry;
    // Last point, or the green is in reach after it: if a full shot would leave under 50 yd, lay up shorter.
    const last = i === max - 1 || leftAfter <= longest(false);
    const go = last && leftAfter < HALF && total - done - wedge > 0 ? total - done - wedge : carry;
    done += go;
    points.push(pointOnLine(line, done));
  }
  return points;
}

/** Default distance a lay-up leaves to the middle of the green, for an extra shot: 100 yards. */
export const DEFAULT_APPROACH = 100 * YD;
/** Most extra shots a player can add on one hole. */
export const MAX_EXTRA = 2;
/** Most playing points on one hole (app's plus extra, or the player's own). */
export const MAX_POINTS = 4;
/** Shortest shot between two points the app will plan. */
const MIN_SHOT = 30;

/**
 * Playing points with extra shots for a shorter hitter: one more point for each extra shot, the last one leaving
 * `approach` to the green (e.g. 100 yd), the others evenly spaced before it. With no extra shots, the usual points.
 */
export function extraPoints(base: LatLng[], line: LatLng[], extra: number, approach = DEFAULT_APPROACH): LatLng[] {
  if (extra <= 0) return base;
  const lastAt = lineLength(line) - approach;
  let n = Math.min(MAX_POINTS, base.length + extra);
  while (n > 1 && lastAt / n < MIN_SHOT) n--;
  if (n < 1 || lastAt < MIN_SHOT) return base;
  return Array.from({ length: n }, (_, k) => pointOnLine(line, (lastAt * (k + 1)) / n));
}

/** Where a press near the line of play falls on it (the nearest point of the line), or null when too far off it. */
export function snapToLine(path: LatLng[], p: LatLng, within = 30): LatLng | null {
  let best: { q: LatLng; d: number } | null = null;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i];
    const seg = haversine(a, b);
    if (seg < 0.5) continue;
    // Flat metres along the segment: good enough over a golf hole.
    const k = 111_320 * Math.cos((a.lat * Math.PI) / 180);
    const ax = (b.lng - a.lng) * k, ay = (b.lat - a.lat) * 111_320;
    const px = (p.lng - a.lng) * k, py = (p.lat - a.lat) * 111_320;
    const t = Math.max(0, Math.min(1, (px * ax + py * ay) / (ax * ax + ay * ay)));
    const q = along(a, b, t * seg);
    const d = haversine(q, p);
    if (!best || d < best.d) best = { q, d };
  }
  return best && best.d <= within ? best.q : null;
}

/** Each shot of the plan: from the player (or tee) to each point, then to the green, with a club and plays-like. */
export function planShots(origin: LatLng, points: LatLng[], green: LatLng, bag: BagClub[], heights: HeightGrid | null, wind?: Wind | null): PlanShot[] {
  const stops = [...points, green];
  let from = origin;
  return stops.map((to, i) => {
    const metres = haversine(from, to);
    const plays = playsLike(metres, from, to, heights, wind);
    const shot: PlanShot = { to, metres, plays, club: clubFromBag(plays?.metres ?? metres, bag), left: haversine(to, green), green: i === stops.length - 1 };
    from = to;
    return shot;
  });
}

/**
 * The plan for this hole from where the player is. Points the player dragged (saved on the phone) are used while they
 * are still ahead; otherwise they are worked out from the bag. Null when there is nothing to plan or anything is missing.
 */
export function makePlan(args: {
  hole: HoleMap;
  par: number | null;
  origin: LatLng | null;
  fromTee: boolean;
  bag: BagClub[];
  heights: HeightGrid | null;
  saved: LatLng[] | null;
  wind?: Wind | null;
  /** Extra shots the player added on this hole (0 = the app's usual plan). */
  extra?: number;
  /** What a lay-up should leave to the green, in metres. */
  approach?: number;
}): Plan | null {
  const { hole, par, origin, fromTee, bag, heights, saved, wind, extra = 0, approach = DEFAULT_APPROACH } = args;
  if (!par || !origin) return null;
  // Par 3s are one shot, unless the player added a shot or a point of their own.
  if (par < 4 && extra <= 0 && !saved?.length) return null;
  const line = playLine(hole, origin);
  if (!line) return null;
  const green = line[line.length - 1];
  const toGreen = haversine(origin, green);
  const ahead = (saved ?? []).filter((p) => haversine(p, green) < toGreen - AHEAD_METRES);
  const custom = ahead.length > 0;
  const points = custom
    ? ahead.sort((a, b) => haversine(b, green) - haversine(a, green))
    : extraPoints(par < 4 ? [] : autoPoints(par, line, bag, fromTee, wind), line, extra, approach);
  if (!points.length) return null;
  return { points, shots: planShots(origin, points, green, bag, heights, wind), custom };
}

/** Phone storage key for a player's own points on a hole from one tee. */
export const planKey = (slug: string, hole: number, tee: string) => `teeslot:plan:${slug}:${hole}:${tee.toLowerCase()}`;

export function readSaved(key: string): LatLng[] | null {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? "null");
    if (!Array.isArray(v)) return null;
    const pts = v.filter((p) => p && Number.isFinite(p.lat) && Number.isFinite(p.lng)).map((p) => ({ lat: Number(p.lat), lng: Number(p.lng) }));
    return pts.length ? pts.slice(0, MAX_POINTS) : null;
  } catch {
    return null;
  }
}

export function writeSaved(key: string, points: LatLng[] | null) {
  try {
    if (points?.length) localStorage.setItem(key, JSON.stringify(points));
    else localStorage.removeItem(key);
  } catch {}
}

/** Phone storage key for how many extra shots a player added on a hole from one tee. */
export const extraKey = (slug: string, hole: number, tee: string) => `teeslot:extra:${slug}:${hole}:${tee.toLowerCase()}`;
/** Phone storage key for the distance a lay-up should leave (metres), one for all holes. */
export const APPROACH_KEY = "teeslot:approach";

export function readNumber(key: string, fallback: number, min: number, max: number): number {
  try {
    const v = Number(localStorage.getItem(key));
    return localStorage.getItem(key) != null && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fallback;
  } catch {
    return fallback;
  }
}

export function writeNumber(key: string, v: number | null) {
  try {
    if (v == null) localStorage.removeItem(key);
    else localStorage.setItem(key, String(v));
  } catch {}
}
