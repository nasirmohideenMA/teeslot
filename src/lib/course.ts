// Course map and GPS: distances, hole finding and pace of play. Pure, no database.

export type LatLng = { lat: number; lng: number };
export type Tee = LatLng & { name: string };
export type HazardType = "bunker" | "water" | "dogleg" | "other";
export type Hazard = LatLng & { type: HazardType; label: string };
export type Green = { front: LatLng | null; middle: LatLng | null; back: LatLng | null };
/** Where a hole's positions came from: traced from a satellite photo (rough), placed on the map, or recorded on a course walk. */
export type MapSource = "estimate" | "map" | "walk";
export type HoleMap = { hole: number; tees: Tee[]; green: Green; hazards: Hazard[]; source?: MapSource };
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
export const OFF_COURSE_METRES = 2000;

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

/** Everything the hole screen shows. Far from the course (or no GPS) we measure from the first tee. */
export function holeDistances(h: HoleMap, player: LatLng | null, allHoles: HoleMap[] = [h]): HoleDistances {
  const far = !player || distanceToCourse(allHoles, player) > OFF_COURSE_METRES;
  const origin = far ? (h.tees[0] ?? null) : player;
  const d = (q: LatLng | null) => (origin && q ? haversine(origin, q) : null);
  return {
    fromTee: far,
    origin,
    front: d(h.green.front),
    middle: d(greenMiddle(h)),
    back: d(h.green.back),
    hazards: h.hazards.map((z) => ({ ...z, distance: origin ? haversine(origin, z) : NaN })),
  };
}

/** Hole order for a group that starts on a given tee, e.g. start 10 -> 10..18, 1..9. */
export function holeOrder(startHole: number): number[] {
  const s = Number.isInteger(startHole) && startHole >= 1 && startHole <= 18 ? startHole : 1;
  return Array.from({ length: 18 }, (_, i) => ((s - 1 + i) % 18) + 1);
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
 */
export function paceOf(o: {
  teeMinutes: number;
  nowMinutes: number;
  startHole: number;
  currentHole: number | null;
  paceMinutes?: number;
  graceMinutes?: number;
}): Pace {
  const per = (o.paceMinutes || DEFAULT_PACE_MINUTES) / 18;
  const minutesOnCourse = o.nowMinutes - o.teeMinutes;
  if (minutesOnCourse < 0) return { started: false, minutesOnCourse, holesDone: null, lateBy: null, slow: false };
  if (o.currentHole == null) return { started: true, minutesOnCourse, holesDone: null, lateBy: null, slow: false };
  const holesDone = holeOrder(o.startHole).indexOf(o.currentHole);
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

// ---------- suggested club ----------

/** Typical carry of each club in yards for a player whose 7 iron goes 150 yards. Scaled for each player. */
export const CLUBS: [string, number][] = [
  ["Driver", 230],
  ["3 wood", 210],
  ["5 wood", 195],
  ["Hybrid", 180],
  ["5 iron", 170],
  ["6 iron", 160],
  ["7 iron", 150],
  ["8 iron", 140],
  ["9 iron", 130],
  ["Pitching wedge", 120],
  ["Gap wedge", 105],
  ["Sand wedge", 90],
  ["Lob wedge", 70],
];
export const DEFAULT_SEVEN_IRON = 150;

/**
 * The club to hit a given distance, for a player whose 7 iron carries `sevenIron` yards.
 * Picks the shortest club that gets there; past the driver it is still the driver.
 */
export function suggestClub(metres: number | null | undefined, sevenIron = DEFAULT_SEVEN_IRON): string | null {
  if (metres == null || !Number.isFinite(metres) || metres <= 0) return null;
  const k = (Number.isFinite(sevenIron) && sevenIron >= 60 && sevenIron <= 250 ? sevenIron : DEFAULT_SEVEN_IRON) / 150;
  const yards = metres / 0.9144;
  if (yards <= 15) return "Putter or chip";
  if (yards <= 45 * k) return "Chip or pitch";
  if (yards <= 60 * k) return "Lob wedge, part swing";
  for (let i = CLUBS.length - 1; i >= 0; i--) if (CLUBS[i][1] * k >= yards - 4) return CLUBS[i][0];
  return "Driver";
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
