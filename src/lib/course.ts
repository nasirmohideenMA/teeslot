// Course map and GPS: distances, hole finding and pace of play. Pure, no database.

export type LatLng = { lat: number; lng: number };
export type Tee = LatLng & { name: string };
export type HazardType = "bunker" | "water" | "dogleg" | "other";
export type Hazard = LatLng & { type: HazardType; label: string };
export type Green = { front: LatLng | null; middle: LatLng | null; back: LatLng | null };
/** Where a hole's positions came from: traced from a satellite photo (rough), placed on the map, or recorded on a course walk. */
export type MapSource = "estimate" | "map" | "walk";
export type HoleMap = { hole: number; tees: Tee[]; green: Green; hazards: Hazard[]; source?: MapSource; updatedAt?: string };
export type Unit = "yd" | "m";

export const HAZARD_TYPES: Record<HazardType, string> = {
  bunker: "Bunker",
  water: "Water",
  dogleg: "Dogleg / layup",
  other: "Other",
};

/** Default pace for 18 holes: 4 hours 15 minutes. */
export const DEFAULT_PACE_MINUTES = 255;
/** Positions older than this are ignored on the staff screen. */
export const FRESH_MINUTES = 15;
/** Further than this from every hole and we say the player is not on the course. */
export const OFF_COURSE_METRES = 600;
/** A phone position less accurate than this is not used for live distances. */
export const WEAK_GPS_METRES = 50;
/** A course-walk reading less accurate than this is not saved. */
export const WALK_MAX_METRES = 20;
/** A course-walk reading further than this from the rest of the course is a mistake (e.g. tapped at home). */
export const WALK_AWAY_METRES = 1000;

const R = 6371008.8; // mean Earth radius in metres
const rad = (d: number) => (d * Math.PI) / 180;

/** Great-circle distance in metres. */
export function haversine(a: LatLng, b: LatLng): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function toUnit(metres: number, unit: Unit): number {
  return Math.round(unit === "yd" ? metres / 0.9144 : metres);
}

export function formatDistance(metres: number | null | undefined, unit: Unit): string {
  if (metres == null || !Number.isFinite(metres)) return "–";
  return `${toUnit(metres, unit)} ${unit === "yd" ? "yd" : "m"}`;
}

/** Point a given number of metres along the line from a towards b (or beyond). */
export function along(a: LatLng, b: LatLng, metres: number): LatLng {
  const d = haversine(a, b);
  if (d === 0) return { ...a };
  const f = metres / d;
  return { lat: a.lat + (b.lat - a.lat) * f, lng: a.lng + (b.lng - a.lng) * f };
}

/** Shortest distance in metres from p to the segment a-b (flat-earth, fine at golf-course scale). */
export function distanceToSegment(p: LatLng, a: LatLng, b: LatLng): number {
  const k = Math.cos(rad(p.lat));
  const toXY = (q: LatLng) => ({ x: rad(q.lng) * k * R, y: rad(q.lat) * R });
  const P = toXY(p);
  const A = toXY(a);
  const B = toXY(b);
  const dx = B.x - A.x;
  const dy = B.y - A.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((P.x - A.x) * dx + (P.y - A.y) * dy) / len2));
  return Math.hypot(P.x - (A.x + t * dx), P.y - (A.y + t * dy));
}

/** The middle of the green, or the best point we have for it. */
export function greenMiddle(h: HoleMap): LatLng | null {
  const g = h.green;
  if (g.middle) return g.middle;
  if (g.front && g.back) return { lat: (g.front.lat + g.back.lat) / 2, lng: (g.front.lng + g.back.lng) / 2 };
  return g.front ?? g.back ?? null;
}

export type Flag = "front" | "middle" | "back";
/** The flag colours on the club's card: red front, white middle, yellow back. */
export const FLAG_NAMES: Record<Flag, { colour: string; word: string; hex: string }> = {
  front: { colour: "Red", word: "Front", hex: "#dc2626" },
  middle: { colour: "White", word: "Middle", hex: "#ffffff" },
  back: { colour: "Yellow", word: "Back", hex: "#facc15" },
};

/**
 * Where the flag is on a green for the day's flag position: halfway between the middle and the front (or back) dot.
 * Null when no flag is set, or the green lacks the dots to place it (distances then stay to the middle).
 */
export function flagPoint(h: HoleMap, flag: Flag | null | undefined): LatLng | null {
  if (!flag) return null;
  const mid = greenMiddle(h);
  if (!mid) return null;
  if (flag === "middle") return mid;
  const edge = h.green[flag];
  if (!edge || haversine(edge, mid) < 1) return null;
  return { lat: (mid.lat + edge.lat) / 2, lng: (mid.lng + edge.lng) / 2 };
}

/** Which hole a position is on: the hole whose tee-to-green line is closest. Null when off the course. */
export function nearestHole(holes: HoleMap[], p: LatLng, maxMetres = 150): number | null {
  let best: { hole: number; d: number } | null = null;
  for (const h of holes) {
    const g = greenMiddle(h);
    if (!g) continue;
    const ds = h.tees.length ? h.tees.map((t) => distanceToSegment(p, t, g)) : [haversine(p, g)];
    const d = Math.min(...ds);
    if (!best || d < best.d) best = { hole: h.hole, d };
  }
  return best && best.d <= maxMetres ? best.hole : null;
}

/** Distance from p to the nearest mapped point of the course. */
export function distanceToCourse(holes: HoleMap[], p: LatLng): number {
  let best = Infinity;
  for (const h of holes) {
    for (const q of [...h.tees, h.green.front, h.green.middle, h.green.back, ...h.hazards]) {
      if (q) best = Math.min(best, haversine(p, q));
    }
  }
  return best;
}

export type HoleDistances = {
  fromTee: boolean; // true when the player is far away and we measure from the tee instead
  origin: LatLng | null;
  front: number | null;
  middle: number | null;
  back: number | null;
  hazards: (Hazard & { distance: number })[];
};

/**
 * Why a reading taken on a course walk should not be saved, or null when it is fine to save.
 * `accuracy` is the phone's best GPS accuracy in metres.
 */
export function walkProblem(accuracy: number, p: LatLng, holes: HoleMap[]): string | null {
  if (!Number.isFinite(accuracy) || accuracy > WALK_MAX_METRES)
    return `GPS too weak (±${Math.round(accuracy)} m), so this was not saved. Step into the open, wait a moment and try again.`;
  const away = distanceToCourse(holes, p);
  if (Number.isFinite(away) && away > WALK_AWAY_METRES)
    return `You seem to be ${away >= 10_000 ? `${Math.round(away / 1000)} km` : `${(away / 1000).toFixed(1)} km`} from the course, so this was not saved. Record it standing on the spot.`;
  return null;
}

/** How far off a hole's line of play a player can be and still get distances from where they stand. */
export const NEAR_HOLE_METRES = 100;

/** Distance from p to a hole's line of play: from each tee through any dogleg corners to the middle of the green. */
export function distanceToHole(h: HoleMap, p: LatLng): number {
  const g = greenMiddle(h);
  if (!g) return Infinity;
  const corners = h.hazards.filter((z) => z.type === "dogleg").sort((a, b) => haversine(b, g) - haversine(a, g));
  let best = haversine(p, g);
  for (const t of h.tees.length ? h.tees : [g]) {
    const path: LatLng[] = [t, ...corners, g];
    for (let i = 1; i < path.length; i++) best = Math.min(best, distanceToSegment(p, path[i - 1], path[i]));
  }
  return best;
}

/** How far off the line of the hole being played a player can be and still be measured from where they stand. */
export const IN_PLAY_METRES = 150;

/**
 * Has the player reached the hole they are playing, for measuring from where they stand? Yes on its tee, or anywhere
 * level with the tee or past it within IN_PLAY_METRES of the line of play (a neighbouring fairway counts). Not while
 * still walking to the tee from the last green: the hole is then shown from its tee, like a yardage book.
 */
export function reachedHole(h: HoleMap, p: LatLng): boolean {
  const g = greenMiddle(h);
  const tee = h.tees[0];
  if (!g || !tee) return false;
  if (h.tees.some((t) => haversine(t, p) <= ON_TEE_METRES)) return true;
  if (distanceToHole(h, p) > IN_PLAY_METRES) return false;
  // Level with the tee or past it, looking down the first leg of the hole (to the dogleg corner, or the green).
  const corners = h.hazards.filter((z) => z.type === "dogleg").sort((a, b) => haversine(b, g) - haversine(a, g));
  const to = corners[0] ?? g;
  const k = Math.cos(rad(tee.lat));
  const x = (q: LatLng) => (q.lng - tee.lng) * k;
  const y = (q: LatLng) => q.lat - tee.lat;
  return x(p) * x(to) + y(p) * y(to) >= 0;
}

/**
 * Everything the hole screen shows. Measured from the player when they are on or near this hole; otherwise (no GPS,
 * away from the course, or over on another hole looking ahead) from the first tee, so the line of play always runs
 * tee to green and never sideways across the course.
 */
export function holeDistances(
  h: HoleMap,
  player: LatLng | null,
  allHoles: HoleMap[] = [h],
  /**
   * Whether this is the hole the player is on (see lib/hole-tracker). Only that hole measures from the player, even
   * from a neighbouring fairway, once they have reached its tee; every other hole from its tee.
   * Left out: from the player when they stand near this hole.
   */
  inPlay?: boolean,
): HoleDistances {
  const far =
    !player ||
    distanceToCourse(allHoles, player) > OFF_COURSE_METRES ||
    (inPlay === undefined ? distanceToHole(h, player) > NEAR_HOLE_METRES : !inPlay || !reachedHole(h, player));
  const origin = far ? (h.tees[0] ?? null) : player;
  const d = (q: LatLng | null) => (origin && q ? haversine(origin, q) : null);
  const edges = origin ? greenEdges(h, origin) : null;
  return {
    fromTee: far,
    origin,
    front: edges ? edges.front : d(h.green.front),
    middle: d(greenMiddle(h)),
    back: edges ? edges.back : d(h.green.back),
    hazards: h.hazards.map((z) => ({ ...z, distance: origin ? haversine(origin, z) : NaN })),
  };
}

/** How wide a green is taken to be, against its front-to-back length, until its outline is traced. */
export const GREEN_WIDTH_RATIO = 0.75;

/**
 * Front and back of the green as seen from where the player stands: the near and far edge of the green along
 * the player's line to the middle. Until a green's outline is traced, the green is taken to be an oval drawn
 * from its three dots: front to back is its length (the front and back halves can differ), and it is
 * GREEN_WIDTH_RATIO as wide. From the fairway this gives the same numbers as the front and back dots; from the
 * side or from behind the green it still gives the near and far edge. Null when the green lacks a dot.
 * Standing on the green, front is 0.
 */
export function greenEdges(h: HoleMap, from: LatLng): { front: number; back: number } | null {
  const { front, middle, back } = h.green;
  if (!front || !middle || !back) return null;
  // Flat metres around the middle of the green: x east, y north.
  const k = 111_320 * Math.cos(rad(middle.lat));
  const xy = (q: LatLng) => ({ x: (q.lng - middle.lng) * k, y: (q.lat - middle.lat) * 111_320 });
  const F = xy(front);
  const B = xy(back);
  const P = xy(from);
  const toFront = Math.hypot(F.x, F.y);
  const toBack = Math.hypot(B.x, B.y);
  const length = toFront + toBack;
  const dist = Math.hypot(P.x, P.y);
  if (length < 1 || dist < 0.01) return null;
  // The green's long axis, pointing from front to back.
  const ax = { x: (B.x - F.x) / Math.hypot(B.x - F.x, B.y - F.y), y: (B.y - F.y) / Math.hypot(B.x - F.x, B.y - F.y) };
  const halfWidth = Math.max(3, (GREEN_WIDTH_RATIO * length) / 2);
  // Distance from the middle to the oval's edge in a direction (unit vector).
  const edge = (dx: number, dy: number) => {
    const along = dx * ax.x + dy * ax.y;
    const across = -dx * ax.y + dy * ax.x;
    const half = Math.max(1, along >= 0 ? toBack : toFront);
    return 1 / Math.sqrt((along / half) ** 2 + (across / halfWidth) ** 2);
  };
  const ux = -P.x / dist; // from the player towards the middle
  const uy = -P.y / dist;
  return { front: Math.max(0, dist - edge(-ux, -uy)), back: dist + edge(ux, uy) };
}

/** Hole order for a group that starts on a given tee, e.g. start 10 -> 10..18, 1..9. */
export function holeOrder(startHole: number): number[] {
  const s = Number.isInteger(startHole) && startHole >= 1 && startHole <= 18 ? startHole : 1;
  return Array.from({ length: 18 }, (_, i) => ((s - 1 + i) % 18) + 1);
}

/** Hole order for a 9 or 18 hole round from a starting tee. Nine holes stay on the starting tee's nine (3 -> 3..9, 1, 2). */
export function roundOrder(holes: number, startHole: number): number[] {
  const order = holeOrder(startHole);
  if (holes !== 9) return order;
  const first = order[0] >= 10 ? 10 : 1;
  return Array.from({ length: 9 }, (_, i) => first + ((order[0] - first + i) % 9));
}

/** The club's target for a 9 or 18 hole round, in minutes (9 holes: the 9-hole setting, else half of 18). */
export function paceTarget(t: { nine: number | null; eighteen: number }, holes: number): number {
  return holes === 9 ? t.nine || Math.round(t.eighteen / 2) : t.eighteen;
}

export type Pace = {
  started: boolean;
  minutesOnCourse: number;
  holesDone: number | null; // holes finished before the current one
  lateBy: number | null; // minutes behind the club's pace (negative = ahead)
  slow: boolean;
};

/**
 * Pace for a group. A group is "slow" when it is still on a hole it should already have
 * finished: time on course > (holes done + 1) x minutes per hole + a few minutes' grace.
 * Where it is comes from the hole a phone is on (GPS), or from how many holes are on the card.
 * paceMinutes is the target for the round being played (9 or 18 holes).
 */
export function paceOf(o: {
  teeMinutes: number;
  nowMinutes: number;
  startHole: number;
  currentHole: number | null;
  holesDone?: number | null;
  holes?: number;
  paceMinutes?: number;
  graceMinutes?: number;
}): Pace {
  const holes = o.holes === 9 ? 9 : 18;
  const per = (o.paceMinutes || (DEFAULT_PACE_MINUTES * holes) / 18) / holes;
  const minutesOnCourse = o.nowMinutes - o.teeMinutes;
  if (minutesOnCourse < 0) return { started: false, minutesOnCourse, holesDone: null, lateBy: null, slow: false };
  const at = o.currentHole == null ? -1 : roundOrder(holes, o.startHole).indexOf(o.currentHole);
  const fromCard = o.holesDone != null && o.holesDone > 0 ? Math.min(o.holesDone, holes - 1) : -1;
  const holesDone = Math.max(at, fromCard);
  if (holesDone < 0) return { started: true, minutesOnCourse, holesDone: null, lateBy: null, slow: false };
  const lateBy = Math.round(minutesOnCourse - (holesDone + 1) * per);
  return { started: true, minutesOnCourse, holesDone, lateBy, slow: lateBy > (o.graceMinutes ?? 5) };
}

export function formatDuration(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  return m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m` : `${m} min`;
}

/** Compass bearing in degrees (0 = north, 90 = east) from a to b. */
export function bearing(a: LatLng, b: LatLng): number {
  const y = Math.sin(rad(b.lng - a.lng)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lng - a.lng));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/** A point `metres` away from `p` in compass direction `deg`. Good enough over a golf hole. */
export function offset(p: LatLng, deg: number, metres: number): LatLng {
  const r = rad(deg);
  const lat = p.lat + (metres * Math.cos(r)) / 111_320;
  const lng = p.lng + (metres * Math.sin(r)) / (111_320 * Math.cos(rad(p.lat)));
  return { lat: Math.round(lat * 1e7) / 1e7, lng: Math.round(lng * 1e7) / 1e7 };
}

/**
 * The green after the middle is recorded on a course walk: front and back move with it, keeping their spacing,
 * or are set 12 m either side along the line from the first tee when the hole has none yet.
 */
export function greenFromMiddle(h: HoleMap, middle: LatLng): HoleMap["green"] {
  const old = h.green.middle;
  const shift = (q: LatLng | null): LatLng | null =>
    q && old ? { lat: Math.round((q.lat + middle.lat - old.lat) * 1e7) / 1e7, lng: Math.round((q.lng + middle.lng - old.lng) * 1e7) / 1e7 } : null;
  let front = shift(h.green.front);
  let back = shift(h.green.back);
  if ((!front || !back) && h.tees[0]) {
    const deg = bearing(h.tees[0], middle);
    front = front ?? offset(middle, deg + 180, 12);
    back = back ?? offset(middle, deg, 12);
  }
  return { front, middle, back };
}

// ---------- suggested club ----------

/** Kinds of club, for grouping the list on My bag. */
export type ClubKind = "Woods" | "Hybrids" | "Irons" | "Wedges" | "Putter";

/**
 * Every club a player can carry, longest first, with its typical carry in yards for a player whose 7 iron goes
 * 150 yards (scaled for each player) and whether it is in the standard bag. The putter has no distance.
 */
export const CLUB_LIST: { name: string; yards: number; kind: ClubKind; std?: true; note?: string }[] = [
  { name: "Driver", yards: 230, kind: "Woods", std: true },
  { name: "Mini driver", yards: 220, kind: "Woods" },
  { name: "2 wood", yards: 215, kind: "Woods" },
  { name: "3 wood", yards: 210, kind: "Woods", std: true },
  { name: "4 wood", yards: 202, kind: "Woods" },
  { name: "5 wood", yards: 195, kind: "Woods", std: true },
  { name: "7 wood", yards: 185, kind: "Woods" },
  { name: "9 wood", yards: 175, kind: "Woods" },
  { name: "11 wood", yards: 167, kind: "Woods" },
  { name: "2 hybrid", yards: 200, kind: "Hybrids" },
  { name: "3 hybrid", yards: 190, kind: "Hybrids" },
  { name: "4 hybrid", yards: 180, kind: "Hybrids", std: true },
  { name: "5 hybrid", yards: 172, kind: "Hybrids" },
  { name: "6 hybrid", yards: 163, kind: "Hybrids" },
  { name: "7 hybrid", yards: 155, kind: "Hybrids" },
  { name: "1 iron", yards: 205, kind: "Irons" },
  { name: "2 iron", yards: 195, kind: "Irons" },
  { name: "3 iron", yards: 185, kind: "Irons" },
  { name: "4 iron", yards: 178, kind: "Irons" },
  { name: "5 iron", yards: 170, kind: "Irons", std: true },
  { name: "6 iron", yards: 160, kind: "Irons", std: true },
  { name: "7 iron", yards: 150, kind: "Irons", std: true },
  { name: "8 iron", yards: 140, kind: "Irons", std: true },
  { name: "9 iron", yards: 130, kind: "Irons", std: true },
  { name: "Pitching wedge", yards: 120, kind: "Wedges", std: true },
  { name: "Gap wedge", note: "50°", yards: 105, kind: "Wedges", std: true },
  { name: "52° wedge", yards: 100, kind: "Wedges" },
  { name: "Sand wedge", note: "54–56°", yards: 90, kind: "Wedges", std: true },
  { name: "Lob wedge", note: "58–60°", yards: 70, kind: "Wedges", std: true },
  { name: "High-lob wedge", note: "62–64°", yards: 58, kind: "Wedges" },
  { name: "Chipper", yards: 45, kind: "Wedges" },
  { name: "Putter", yards: 0, kind: "Putter", std: true },
];

/** Most clubs a player may carry (Rules of Golf 4.1b), putter included. */
export const MAX_CLUBS = 14;

/** Old names saved before the full club list, so earlier bags and marked shots still count. */
const OLD_NAMES: Record<string, string> = {
  Hybrid: "4 hybrid",
};

/** A club's current name (an old name is mapped to its new one); null if it isn't a club. */
export function clubName(s: unknown): string | null {
  if (typeof s !== "string") return null;
  const n = OLD_NAMES[s] ?? s;
  return CLUB_LIST.some((c) => c.name === n) ? n : null;
}

/** Clubs that hit a distance: everything but the putter. */
export const CLUBS: [string, number][] = CLUB_LIST.filter((c) => c.kind !== "Putter").map((c) => [c.name, c.yards]);
export const DEFAULT_SEVEN_IRON = 150;

/** One club in a player's bag: carry in yards, whether it is in the bag, and whether it is a favourite. */
export type BagClub = { name: string; yards: number; inBag: boolean; fav: boolean };

/** Every club, scaled to the player's 7 iron; the standard 14 (13 clubs and a putter) are in the bag. */
export function defaultBag(sevenIron = DEFAULT_SEVEN_IRON): BagClub[] {
  const k = (Number.isFinite(sevenIron) && sevenIron >= 60 && sevenIron <= 250 ? sevenIron : DEFAULT_SEVEN_IRON) / 150;
  return CLUB_LIST.map((c) => ({ name: c.name, yards: Math.round(c.yards * k), inBag: !!c.std, fav: false }));
}

/**
 * A typical bag for a handicap, for guests who haven't set their own: a 7 iron of about 168 yd for scratch,
 * 1.5 yd shorter per stroke (about 145 yd at 15, 126 yd at 28), the rest scaled from it.
 */
export function typicalBag(handicap: number | null): BagClub[] {
  if (handicap == null || !Number.isFinite(handicap)) return defaultBag();
  const h = Math.min(54, Math.max(-5, handicap));
  return defaultBag(Math.round(Math.min(175, Math.max(110, 168 - 1.5 * h))));
}

export const bagCount = (bag: BagClub[]) => bag.filter((c) => c.inBag).length;

/**
 * Clean a bag from untrusted input. Unknown clubs are dropped; missing ones are added out of the bag (the putter
 * stays in, since bags saved before it was listed always had one). Old club names are mapped to the new ones.
 */
export function parseBag(v: unknown): BagClub[] {
  const given = new Map<string, Record<string, unknown>>();
  for (const c of Array.isArray(v) ? v : [])
    if (c && typeof c === "object") {
      const n = clubName((c as Record<string, unknown>).name);
      if (n && !given.has(n)) given.set(n, c as Record<string, unknown>);
    }
  const base = defaultBag();
  if (!given.size) return base;
  return base.map((d) => {
    const g = given.get(d.name);
    if (!g) return { ...d, inBag: d.name === "Putter" };
    const y = Math.round(Number(g.yards));
    return { name: d.name, yards: d.name === "Putter" ? 0 : y >= 10 && y <= 400 ? y : d.yards, inBag: g.inBag !== false, fav: g.fav === true };
  });
}

/**
 * The club to hit a given distance from the player's bag: the shortest club that gets there
 * (a few yards' leeway). A favourite within 6 yards of the distance wins. Past the longest club, the longest club.
 */
export function clubFromBag(metres: number | null | undefined, bag: BagClub[]): string | null {
  if (metres == null || !Number.isFinite(metres) || metres <= 0) return null;
  const yards = metres / 0.9144;
  const clubs = bag.filter((c) => c.inBag && c.name !== "Putter" && c.yards > 0).sort((a, b) => a.yards - b.yards);
  if (!clubs.length) return null;
  const shortest = clubs[0].yards;
  if (yards <= 15) return "Putter or chip";
  if (yards <= shortest * 0.65) return "Chip or pitch";
  if (yards <= shortest - 6) return `${clubs[0].name}, part swing`;
  const fav = clubs.filter((c) => c.fav && Math.abs(c.yards - yards) <= 6).sort((a, b) => Math.abs(a.yards - yards) - Math.abs(b.yards - yards))[0];
  if (fav) return fav.name;
  return (clubs.find((c) => c.yards >= yards - 4) ?? clubs[clubs.length - 1]).name;
}

/**
 * Whether a distance can be reached in one full shot with the player's longest club (a few yards' grace).
 * Beyond that a club for the whole distance would mislead (e.g. "Driver" for 429 yards).
 */
export function inReach(metres: number | null | undefined, bag: BagClub[]): boolean {
  if (metres == null || !Number.isFinite(metres)) return false;
  const longest = Math.max(0, ...bag.filter((c) => c.inBag && c.name !== "Putter").map((c) => c.yards));
  return metres / 0.9144 <= longest + 4;
}

/**
 * The group ahead, from other players' shared positions (each { lat, lng, hole }): someone on the player's hole
 * nearer its green than the player, or on the next hole. Players within 40 m are taken to be the player's own group.
 * Returns the nearest such position (this hole before the next) with its distance from the player, or null.
 */
export function groupAhead(
  me: LatLng,
  myHole: number | null,
  holes: HoleMap[],
  others: (LatLng & { hole: number | null })[],
): (LatLng & { hole: number; metres: number }) | null {
  if (myHole == null) return null;
  const h = holes.find((x) => x.hole === myHole);
  const green = h ? greenMiddle(h) : null;
  const next = myHole < 18 ? myHole + 1 : 1;
  const mine = green ? haversine(me, green) : null;
  let best: (LatLng & { hole: number; metres: number }) | null = null;
  for (const o of others) {
    if (o.hole == null || !Number.isFinite(o.lat) || !Number.isFinite(o.lng)) continue;
    const metres = haversine(me, o);
    if (metres < 40) continue;
    const ahead = o.hole === next || (o.hole === myHole && green != null && mine != null && haversine(o, green) < mine);
    if (!ahead) continue;
    // Someone on this hole comes first; the next hole only when this hole is clear.
    const better = !best || (o.hole === myHole) !== (best.hole === myHole) ? !best || o.hole === myHole : metres < best.metres;
    if (better) best = { lat: o.lat, lng: o.lng, hole: o.hole, metres };
  }
  return best;
}

/** GPS strength as 0 to 4 bars from the accuracy the phone reports: 4 within 5 m, 3 within 10, 2 within 20, 1 within 50. */
export function gpsBars(accuracy: number | null | undefined): 0 | 1 | 2 | 3 | 4 {
  if (accuracy == null || !Number.isFinite(accuracy) || accuracy < 0) return 0;
  return accuracy <= 5 ? 4 : accuracy <= 10 ? 3 : accuracy <= 20 ? 2 : accuracy <= WEAK_GPS_METRES ? 1 : 0;
}

/** Short club names for small labels on the map: Dr, 3W, 4H, 5i, PW, GW, SW, LW, 52°. */
export function clubShort(name: string): string {
  const fixed: Record<string, string> = {
    Driver: "Dr",
    "Mini driver": "MD",
    "Pitching wedge": "PW",
    "Gap wedge": "GW",
    "Sand wedge": "SW",
    "Lob wedge": "LW",
    "High-lob wedge": "HL",
    Chipper: "Ch",
    Putter: "Pt",
  };
  if (fixed[name]) return fixed[name];
  const m = /^(\d+)(°)? (wood|hybrid|iron|wedge)$/.exec(name);
  if (m) return m[2] ? `${m[1]}°` : `${m[1]}${m[3] === "wood" ? "W" : m[3] === "hybrid" ? "H" : "i"}`;
  return name.slice(0, 3);
}

/**
 * How much a club's shots spread sideways compared with the driver's, as an angle. The driver curves most: its low
 * loft and backspin let the same open or closed face bend the ball far more (a fade or draw), and the longer shaft
 * makes the face harder to square. Each step down in length and up in loft spreads less, wedges least.
 */
export function clubSpreadFactor(name: string): number {
  if (name === "Driver") return 1;
  if (name === "Mini driver") return 0.9;
  const kind = CLUB_LIST.find((c) => c.name === name)?.kind;
  const n = Number(/^(\d+)/.exec(name)?.[1] ?? NaN);
  if (kind === "Woods") return n <= 3 ? 0.8 : n <= 5 ? 0.76 : 0.72;
  if (kind === "Hybrids") return 0.7;
  if (kind === "Wedges" || name === "Chipper") return 0.55;
  if (/ iron$/.test(name)) return n <= 4 ? 0.72 : n <= 6 ? 0.68 : n === 7 ? 0.64 : 0.6;
  return 0.65;
}

/**
 * How far either side of the target line a player's shots with a club usually finish (about two shots in three
 * inside), in metres at the given carry. Based on Mark Broadie's shot-pattern study of amateur golfers (Columbia
 * Business School, 2009): driver direction spread of 5.5° for an "80 golfer" and 7.9° for a "100 golfer", that is
 * about 4.5° plus 0.12° per handicap stroke; other clubs scale down by clubSpreadFactor. Unknown handicap: 18.
 */
export function clubSpread(name: string, metres: number, handicap: number | null = null): number {
  const h = handicap != null && Number.isFinite(handicap) ? Math.max(0, Math.min(36, handicap)) : 18;
  const deg = (4.5 + 0.12 * h) * clubSpreadFactor(name);
  return Math.tan((deg * Math.PI) / 180) * metres;
}

/** How near a tee counts as "on the tee" for the club arcs: 30 yards. */
export const ON_TEE_METRES = 30 * 0.9144;

/**
 * Clubs to draw as reach arcs from where the player stands. On the tee (within 30 yards of it): the driver (the
 * longest club when there is no driver) and the next four longest, on every hole, par 3s too; the map leaves out an
 * arc that doesn't fit on the screen. Past the tee: the four longest clubs that don't fly past the back of the green.
 * Clubs under 30 yards are left out. `spread` is how far either side of the line that club's shots usually finish,
 * in metres, for the player's handicap (see clubSpread): the arcs are wider for the longer clubs.
 */
export function reachClubs(
  bag: BagClub[],
  toBack: number | null,
  onTee: boolean,
  handicap: number | null = null,
): { name: string; metres: number; spread: number }[] {
  const all = bag.filter((c) => c.inBag && c.name !== "Putter" && c.yards >= 30).sort((a, b) => b.yards - a.yards);
  let list: BagClub[];
  if (onTee) {
    const driver = all.find((c) => c.name === "Driver") ?? all[0];
    list = driver ? [driver, ...all.filter((c) => c !== driver && c.yards <= driver.yards).slice(0, 4)] : [];
  } else {
    if (toBack == null || !Number.isFinite(toBack)) return [];
    list = all.filter((c) => c.yards * 0.9144 <= toBack).slice(0, 4);
  }
  return list.map((c) => ({ name: c.name, metres: c.yards * 0.9144, spread: clubSpread(c.name, c.yards * 0.9144, handicap) }));
}

/**
 * Where a club's arc crosses the line of play (player or tee, through the playing points, to the green): the first
 * spot on the line that far from the start, straight-line, so on a dogleg each arc sits across the line where the
 * ball would land. Past the end of the line, straight on towards its end (the flag). Null without a line.
 */
export function arcCentre(line: LatLng[], metres: number): LatLng | null {
  if (line.length < 2) return null;
  const o = line[0];
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i];
    const da = haversine(o, a), db = haversine(o, b);
    if (db >= metres && da <= metres) {
      // Step along the leg until the spot is that far from the start.
      let lo = 0, hi = 1;
      for (let k = 0; k < 30; k++) {
        const t = (lo + hi) / 2;
        const p = { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t };
        if (haversine(o, p) < metres) lo = t;
        else hi = t;
      }
      const t = (lo + hi) / 2;
      return { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t };
    }
  }
  return offset(o, bearing(o, line[line.length - 1]), metres);
}

/** The club for a distance, for a player whose 7 iron carries `sevenIron` yards and who carries the standard bag. */
export function suggestClub(metres: number | null | undefined, sevenIron = DEFAULT_SEVEN_IRON): string | null {
  return clubFromBag(metres, defaultBag(sevenIron));
}

// ---------- uphill and downhill ----------

/** Ground heights over the course, a grid of metres above sea level (row 0 is the north edge). */
export type HeightGrid = { west: number; north: number; step: number; cols: number; rows: number; h: number[] };

/** Height of the ground at a point, read from the grid between its four nearest values. Null off the grid. */
export function heightAt(g: HeightGrid | null | undefined, p: LatLng | null | undefined): number | null {
  if (!g || !p) return null;
  const x = (p.lng - g.west) / g.step - 0.5;
  const y = (g.north - p.lat) / g.step - 0.5;
  if (x < 0 || y < 0 || x > g.cols - 1 || y > g.rows - 1) return null;
  const x0 = Math.min(Math.floor(x), g.cols - 2), y0 = Math.min(Math.floor(y), g.rows - 2);
  const fx = x - x0, fy = y - y0;
  const v = (c: number, r: number) => g.h[r * g.cols + c];
  return (v(x0, y0) * (1 - fx) + v(x0 + 1, y0) * fx) * (1 - fy) + (v(x0, y0 + 1) * (1 - fx) + v(x0 + 1, y0 + 1) * fx) * fy;
}

/**
 * Weather at the course: wind (speed in km/h, gusts when the forecast has them, and the compass direction it blows
 * FROM, in degrees), and the air (temperature, humidity, sea-level pressure) when the forecast has them. On the hole
 * screen the wind is the felt wind for that hole (see feltWind). Plays-like uses all of it.
 */
export type Wind = { kmh: number; fromDeg: number; gustKmh?: number | null; tempC?: number | null; humidity?: number | null; pressureHpa?: number | null };

/**
 * The forecast is wind at 10 m over open ground; a player standing on the course feels much less (trees, ground
 * level). Members found the forecast about double what they feel on an open hole, so an open hole gets half of it
 * and a hole the club marks as sheltered by trees gets 35% (30% less than an open hole).
 */
export const FELT_OPEN = 0.5;
export const FELT_SHELTERED = 0.35;

/** The wind as it is felt on a hole: speed and gusts scaled down, direction unchanged. */
export function feltWind<W extends Wind>(wind: W | null | undefined, sheltered = false): (W & { gustKmh: number | null }) | null {
  if (!wind || !Number.isFinite(wind.kmh)) return null;
  const k = sheltered ? FELT_SHELTERED : FELT_OPEN;
  return { ...wind, kmh: wind.kmh * k, gustKmh: wind.gustKmh != null && Number.isFinite(wind.gustKmh) ? wind.gustKmh * k : null };
}

export const KMH_PER_MPH = 1.609344;
/** Whole mph from km/h (0 or more). */
export const mph = (kmh: number) => Math.max(0, Math.round(kmh / KMH_PER_MPH));

/** Gusts are shown (small) only when strong: at least 15 mph felt and 7 mph above the steady wind. Null otherwise. */
export function strongGustMph(kmh: number, gustKmh: number | null | undefined): number | null {
  if (gustKmh == null || !Number.isFinite(gustKmh)) return null;
  const g = mph(gustKmh);
  return g >= 15 && g - mph(kmh) >= 7 ? g : null;
}

/**
 * High shots feel the wind more than low ones: wedges and short irons (8 and 9 iron) about a quarter more, driver,
 * woods and hybrids about a quarter less (a starting estimate, to be tuned). Others and unknown clubs: as is.
 */
export function windClubFactor(club: string | null | undefined): number {
  if (!club) return 1;
  const c = club.toLowerCase();
  if (/driver|wood|hybrid/.test(c)) return 0.75;
  if (/wedge|^[89] iron/.test(c)) return 1.25;
  return 1;
}

/**
 * Carries in a player's bag are taken as standard-day numbers: sea level, 25°C, 60% humidity, normal pressure.
 * Thinner air (hotter, higher, more humid, lower pressure) lets the ball fly further, thicker air shorter.
 */
export const BASE_AIR = { tempC: 25, humidity: 60, pressureHpa: 1013.25, altitude: 0 };

/** Air density in kg/m³ from temperature, relative humidity, sea-level pressure and height above the sea. */
export function airDensity(tempC: number, humidity: number, pressureHpa: number, altitude: number): number {
  const T = tempC + 273.15;
  const p = pressureHpa * Math.exp(-altitude / 8434) * 100; // Pa at the course
  const sat = 610.78 * Math.pow(10, (7.5 * tempC) / (tempC + 237.3)); // Pa, water vapour at saturation
  const vapour = (Math.max(0, Math.min(100, humidity)) / 100) * sat;
  return (p - vapour) / (287.05 * T) + vapour / (461.5 * T);
}

/**
 * How much the air changes a shot, in metres (+ plays longer in thick air). A ball's carry changes by about a third
 * of the change in air density, a little more for a driver than a wedge (launch-monitor studies: about 1.1% per
 * 300 m of height, and under 2 yards per 10°C on a mid iron). Missing readings count as the standard day. Capped at 12%.
 */
export function airEffect(metres: number, air: { tempC?: number | null; humidity?: number | null; pressureHpa?: number | null } | null | undefined, altitude: number | null | undefined): number {
  if (metres <= 0) return 0;
  const ok = (v: number | null | undefined, lo: number, hi: number, d: number) => (v != null && Number.isFinite(v) && v >= lo && v <= hi ? v : d);
  const t = ok(air?.tempC, -10, 50, BASE_AIR.tempC);
  const h = ok(air?.humidity, 0, 100, BASE_AIR.humidity);
  const pr = ok(air?.pressureHpa, 950, 1060, BASE_AIR.pressureHpa);
  const alt = ok(altitude, -100, 4000, BASE_AIR.altitude);
  const ref = airDensity(BASE_AIR.tempC, BASE_AIR.humidity, BASE_AIR.pressureHpa, BASE_AIR.altitude);
  const ratio = airDensity(t, h, pr, alt) / ref;
  // Longer shots fly faster and longer through the air, so the air matters more to them.
  const k = 0.28 + 0.08 * Math.min(1, metres / 210);
  const pct = Math.max(-0.12, Math.min(0.12, k * (ratio - 1)));
  return pct * metres;
}

/** Wind over this many km/h is taken as a bad forecast value and capped. */
const WIND_CAP_KMH = 50;

/**
 * How much the wind changes a shot, in metres (+ plays longer). Rule of thumb used by fitters and caddies:
 * a headwind adds about 1% of the distance per mph, a tailwind takes off about 0.5% per mph (it helps less than
 * it hurts), and wind straight across doesn't change the distance. Only the part along the shot counts. Capped at
 * 50 km/h and at 20% of the shot, so a bad forecast value can't give a silly number.
 */
export function windEffect(metres: number, from: LatLng, to: LatLng, wind: Wind | null | undefined, club?: string | null): number {
  if (!wind || !Number.isFinite(wind.kmh) || !Number.isFinite(wind.fromDeg) || wind.kmh <= 0 || metres <= 0) return 0;
  const mph = Math.min(wind.kmh, WIND_CAP_KMH) / 1.609;
  // Positive when the wind comes from where the ball is going (into the player).
  const head = mph * Math.cos(rad(wind.fromDeg - bearing(from, to)));
  const pct = (head > 0 ? head * 1 : head * 0.5) * windClubFactor(club);
  return Math.max(-0.2, Math.min(0.2, pct / 100)) * metres;
}

/**
 * "Plays like" distance from everything the app knows: a target higher than you plays longer by about the rise and
 * downhill shorter (course height map); forecast wind along the shot (see windEffect); and the air, from the
 * forecast temperature, humidity and pressure and the course's height above the sea (see airEffect).
 * `club` (the club for the shot) makes the wind count more for high shots (see windClubFactor).
 * Returns null when together they change it by under 2 m. `rise`, `wind` and `air` are the parts in metres.
 */
export function playsLike(
  metres: number | null,
  from: LatLng | null,
  to: LatLng | null,
  g: HeightGrid | null | undefined,
  wind?: Wind | null,
  club?: string | null,
): { metres: number; rise: number; wind: number; air: number } | null {
  if (metres == null) return null;
  const a = heightAt(g, from), b = heightAt(g, to);
  const rise = a != null && b != null && Math.abs(b - a) >= 1 ? b - a : 0;
  const w = from && to ? windEffect(metres, from, to, wind, club) : 0;
  const windPart = Math.abs(w) >= 1 ? w : 0;
  const ground = a ?? b ?? (g ? g.h.reduce((x, y) => x + y, 0) / (g.h.length || 1) : null);
  const t = wind ? airEffect(metres, wind, ground) : ground != null ? airEffect(metres, null, ground) : 0;
  const airPart = Math.abs(t) >= 1 ? t : 0;
  if (Math.abs(rise + windPart + airPart) < 2) return null;
  return { metres: Math.max(0, metres + rise + windPart + airPart), rise, wind: windPart, air: airPart };
}

/**
 * Plays-like for a shot with the club the player would pick: the club is chosen from the distance without the wind
 * first, then the wind is counted for that club. Returns the plays-like and the club for the final distance.
 */
export function playsLikeWithClub(
  metres: number | null,
  from: LatLng | null,
  to: LatLng | null,
  g: HeightGrid | null | undefined,
  wind: Wind | null | undefined,
  bag: BagClub[],
): { plays: ReturnType<typeof playsLike>; club: string | null } {
  if (metres == null) return { plays: null, club: null };
  const still = playsLike(metres, from, to, g, wind ? { ...wind, kmh: 0 } : null);
  const plays = playsLike(metres, from, to, g, wind, clubFromBag(still?.metres ?? metres, bag));
  return { plays, club: clubFromBag(plays?.metres ?? metres, bag) };
}

/** How the wind meets a hole played from `from` to `to`: into you, helping, or across left to right / right to left. */
export function windWord(wind: Wind, from: LatLng, to: LatLng): "Into you" | "Helping" | "Left to right" | "Right to left" {
  const a = ((wind.fromDeg - bearing(from, to) + 540) % 360) - 180; // -180..180, 0 = straight into
  if (Math.abs(a) <= 45) return "Into you";
  if (Math.abs(a) >= 135) return "Helping";
  return a > 0 ? "Right to left" : "Left to right"; // from the right blows across to the left
}

// ---------- reading and checking map data (editor, import) ----------

const num = (v: unknown) => (typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN);

function point(v: unknown): LatLng | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const lat = num(o.lat);
  const lng = num(o.lng ?? o.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat: Math.round(lat * 1e7) / 1e7, lng: Math.round(lng * 1e7) / 1e7 };
}

/** Clean one hole from untrusted input. Returns an error message or the hole. */
export function parseHole(v: unknown): HoleMap | string {
  if (!v || typeof v !== "object") return "A hole is missing its details.";
  const o = v as Record<string, unknown>;
  const hole = num(o.hole);
  if (!Number.isInteger(hole) || hole < 1 || hole > 18) return "Hole numbers go from 1 to 18.";
  const tees: Tee[] = [];
  for (const t of Array.isArray(o.tees) ? o.tees : []) {
    const p = point(t);
    if (!p) return `Hole ${hole}: a tee has no valid position.`;
    const name = String((t as Record<string, unknown>).name ?? "").trim().slice(0, 30) || "Tee";
    tees.push({ name, ...p });
  }
  const g = (o.green && typeof o.green === "object" ? o.green : {}) as Record<string, unknown>;
  const green: Green = { front: null, middle: null, back: null };
  for (const k of ["front", "middle", "back"] as const) {
    if (g[k] == null) continue;
    const p = point(g[k]);
    if (!p) return `Hole ${hole}: the green ${k} has no valid position.`;
    green[k] = p;
  }
  const hazards: Hazard[] = [];
  for (const z of Array.isArray(o.hazards) ? o.hazards : []) {
    const p = point(z);
    if (!p) return `Hole ${hole}: a hazard has no valid position.`;
    const zo = z as Record<string, unknown>;
    const type = (Object.keys(HAZARD_TYPES) as HazardType[]).includes(zo.type as HazardType) ? (zo.type as HazardType) : "other";
    const label = String(zo.label ?? "").trim().slice(0, 60) || HAZARD_TYPES[type];
    hazards.push({ type, label, ...p });
  }
  if (tees.length > 6) return `Hole ${hole}: at most 6 tees.`;
  if (hazards.length > 20) return `Hole ${hole}: at most 20 hazards.`;
  return { hole, tees, green, hazards };
}

export type CourseFile = { version: 1; holes: HoleMap[]; paceMinutes?: number };

/** Read a course JSON file (as exported by the editor). */
export function parseCourse(v: unknown): CourseFile | string {
  if (!v || typeof v !== "object") return "This is not a TeeSlot course file.";
  const o = v as Record<string, unknown>;
  if (!Array.isArray(o.holes)) return "This is not a TeeSlot course file (no holes found).";
  const holes: HoleMap[] = [];
  for (const h of o.holes) {
    const r = parseHole(h);
    if (typeof r === "string") return r;
    if (holes.some((x) => x.hole === r.hole)) return `Hole ${r.hole} appears twice.`;
    holes.push(r);
  }
  if (!holes.length) return "The file has no holes.";
  const pace = num(o.paceMinutes);
  return {
    version: 1,
    holes: holes.sort((a, b) => a.hole - b.hole),
    ...(Number.isInteger(pace) && pace >= 120 && pace <= 420 ? { paceMinutes: pace } : {}),
  };
}

/** A hole is usable on the GPS screen once it has a tee and a green. */
export const holeReady = (h: HoleMap) => h.tees.length > 0 && greenMiddle(h) != null;

/** Box around everything on a hole, for fitting the map. */
export function holeBounds(h: HoleMap): [LatLng, LatLng] | null {
  const pts = [...h.tees, h.green.front, h.green.middle, h.green.back, ...h.hazards].filter(Boolean) as LatLng[];
  if (!pts.length) return null;
  const lats = pts.map((p) => p.lat);
  const lngs = pts.map((p) => p.lng);
  return [
    { lat: Math.min(...lats), lng: Math.min(...lngs) },
    { lat: Math.max(...lats), lng: Math.max(...lngs) },
  ];
}

// ---------- in-progress scorecard kept on the phone ----------

export type Card = { date: string; scores: Record<string, number> };

/** Which round a card makes: all 18, front 9 or back 9. Null when it isn't complete. */
export function cardRound(card: Card): { holes: 9 | 18; start: 1 | 10 } | null {
  const has = (h: number) => Number(card.scores[h]) >= 1;
  const front = Array.from({ length: 9 }, (_, i) => i + 1).every(has);
  const back = Array.from({ length: 9 }, (_, i) => i + 10).every(has);
  if (front && back) return { holes: 18, start: 1 };
  if (front) return { holes: 9, start: 1 };
  if (back) return { holes: 9, start: 10 };
  return null;
}
