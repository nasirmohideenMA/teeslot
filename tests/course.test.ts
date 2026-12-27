import { test } from "node:test";
import assert from "node:assert/strict";
import {
  along,
  bearing,
  greenEdges,
  gpsBars,
  groupAhead,
  reachClubs,
  arcCentre,
  offset,
  clubSpread,
  inReach,
  greenFromMiddle,
  clubFromBag,
  clubShort,
  defaultBag,
  heightAt,
  parseBag,
  bagCount,
  MAX_CLUBS,
  playsLike,
  airEffect,
  airDensity,
  windEffect,
  windWord,
  feltWind,
  mph,
  strongGustMph,
  windClubFactor,
  playsLikeWithClub,
  suggestClub,
  cardRound,
  distanceToSegment,
  formatDistance,
  formatDuration,
  haversine,
  holeDistances,
  holeOrder,
  nearestHole,
  paceOf,
  paceTarget,
  roundOrder,
  parseCourse,
  parseHole,
  toUnit,
  walkProblem,
  type HoleMap,
} from "../src/lib/course";

const near = (a: number, b: number, tol: number) => assert.ok(Math.abs(a - b) <= tol, `${a} is not within ${tol} of ${b}`);

test("haversine: known distances", () => {
  assert.equal(haversine({ lat: 12.9, lng: 74.9 }, { lat: 12.9, lng: 74.9 }), 0);
  // One degree of latitude is about 111.2 km.
  near(haversine({ lat: 0, lng: 0 }, { lat: 1, lng: 0 }), 111195, 10);
  // One degree of longitude at 60° is half that.
  near(haversine({ lat: 60, lng: 0 }, { lat: 60, lng: 1 }), 55597, 50);
  // London to Paris, about 343.5 km.
  near(haversine({ lat: 51.5074, lng: -0.1278 }, { lat: 48.8566, lng: 2.3522 }), 343_550, 800);
  // Symmetric.
  const a = { lat: 12.9286, lng: 74.8955 };
  const b = { lat: 12.931, lng: 74.893 };
  assert.equal(haversine(a, b), haversine(b, a));
});

test("haversine: golf-hole scale is accurate to a metre", () => {
  const tee = { lat: 12.9286, lng: 74.8955 };
  const green = along(tee, { lat: 12.94, lng: 74.8955 }, 350);
  near(haversine(tee, green), 350, 1);
});

test("yards and metres", () => {
  assert.equal(toUnit(100, "m"), 100);
  assert.equal(toUnit(100, "yd"), 109);
  assert.equal(toUnit(0.9144 * 150, "yd"), 150);
  assert.equal(formatDistance(137.16, "yd"), "150 yd");
  assert.equal(formatDistance(137.16, "m"), "137 m");
  assert.equal(formatDistance(null, "m"), "–");
});

const P = (x: number, y: number) => ({ lat: 12.9286 + y / 111320, lng: 74.8955 + x / (111320 * Math.cos((12.9286 * Math.PI) / 180)) });
const hole = (n: number, x: number, len: number): HoleMap => ({
  hole: n,
  tees: [{ name: "White", ...P(x, 0) }],
  green: { front: P(x, len - 15), middle: P(x, len), back: P(x, len + 15) },
  hazards: [{ type: "bunker", label: "Left fairway bunker", ...P(x - 15, 200) }],
});
const course = [hole(1, 0, 350), hole(2, 80, 160), hole(3, 160, 450)];

test("distance to a hole's line", () => {
  near(distanceToSegment(P(20, 100), P(0, 0), P(0, 350)), 20, 0.5);
  near(distanceToSegment(P(0, -30), P(0, 0), P(0, 350)), 30, 0.5); // behind the tee
  near(distanceToSegment(P(0, 400), P(0, 0), P(0, 350)), 50, 0.5); // past the green
});

test("nearest hole from a position", () => {
  assert.equal(nearestHole(course, P(5, 150)), 1);
  assert.equal(nearestHole(course, P(70, 100)), 2);
  assert.equal(nearestHole(course, P(150, 420)), 3);
  assert.equal(nearestHole(course, P(1000, 1000)), null); // nowhere near
  assert.equal(nearestHole([], P(0, 0)), null);
});

test("distances on the hole screen", () => {
  const d = holeDistances(course[0], P(0, 200), course);
  assert.equal(d.fromTee, false);
  near(d.middle!, 150, 1);
  near(d.front!, 135, 1);
  near(d.back!, 165, 1);
  near(d.hazards[0].distance, 15, 1);
});

test("far from the course: distances are from the tee", () => {
  const far = { lat: 12.87, lng: 74.84 }; // several km away
  const d = holeDistances(course[0], far, course);
  assert.equal(d.fromTee, true);
  near(d.middle!, 350, 1);
  const none = holeDistances(course[0], null, course);
  assert.equal(none.fromTee, true);
  near(none.front!, 335, 1);
});

test("hole order from the starting tee", () => {
  assert.deepEqual(holeOrder(1).slice(0, 3), [1, 2, 3]);
  assert.deepEqual(holeOrder(10).slice(0, 10), [10, 11, 12, 13, 14, 15, 16, 17, 18, 1]);
  assert.equal(holeOrder(99)[0], 1);
});

test("pace of play", () => {
  // 4h15 = 255 min, 14.17 min per hole.
  const base = { teeMinutes: 7 * 60, startHole: 1, paceMinutes: 255 };
  assert.equal(paceOf({ ...base, nowMinutes: 6 * 60 + 50, currentHole: null }).started, false);
  const fine = paceOf({ ...base, nowMinutes: 7 * 60 + 60, currentHole: 5 });
  assert.equal(fine.slow, false);
  assert.equal(fine.holesDone, 4);
  assert.equal(fine.lateBy, -11);
  const slow = paceOf({ ...base, nowMinutes: 7 * 60 + 120, currentHole: 5 });
  assert.equal(slow.slow, true);
  assert.equal(slow.lateBy, 49);
  // Started on 10: hole 12 is their third hole.
  const ten = paceOf({ ...base, startHole: 10, nowMinutes: 7 * 60 + 40, currentHole: 12 });
  assert.equal(ten.holesDone, 2);
  assert.equal(ten.slow, false);
  // Grace: a couple of minutes over isn't flagged.
  const close = paceOf({ ...base, nowMinutes: 7 * 60 + 30, currentHole: 2 });
  assert.equal(close.lateBy, 2);
  assert.equal(close.slow, false);
  // Unknown hole: time on course only.
  const unknown = paceOf({ ...base, nowMinutes: 8 * 60, currentHole: null });
  assert.equal(unknown.minutesOnCourse, 60);
  assert.equal(unknown.slow, false);
});

test("pace from the card and for nine holes", () => {
  assert.deepEqual(roundOrder(9, 3), [3, 4, 5, 6, 7, 8, 9, 1, 2]);
  assert.deepEqual(roundOrder(9, 12), [12, 13, 14, 15, 16, 17, 18, 10, 11]);
  assert.equal(roundOrder(18, 3).length, 18);
  assert.equal(paceTarget({ nine: 127, eighteen: 254 }, 9), 127);
  assert.equal(paceTarget({ nine: null, eighteen: 254 }, 9), 127);
  assert.equal(paceTarget({ nine: 127, eighteen: 254 }, 18), 254);
  // Nine holes in 2h07: 14.1 min a hole. Four holes on the card after 80 minutes: on the fifth, 9 min behind.
  const base = { teeMinutes: 7 * 60, startHole: 3, holes: 9, paceMinutes: 127, currentHole: null };
  const card = paceOf({ ...base, nowMinutes: 7 * 60 + 80, holesDone: 4 });
  assert.equal(card.holesDone, 4);
  assert.equal(card.lateBy, 9);
  assert.equal(card.slow, true);
  // Nothing on the card yet: unknown, never flagged.
  assert.equal(paceOf({ ...base, nowMinutes: 7 * 60 + 80, holesDone: 0 }).lateBy, null);
  // GPS further on than the card (scores not entered yet): the GPS hole counts.
  const gps = paceOf({ ...base, nowMinutes: 7 * 60 + 80, holesDone: 2, currentHole: 8 });
  assert.equal(gps.holesDone, 5);
  assert.equal(gps.slow, false);
});

test("durations", () => {
  assert.equal(formatDuration(45), "45 min");
  assert.equal(formatDuration(255), "4h 15m");
});

test("reading a hole from the editor", () => {
  const h = parseHole({
    hole: 3,
    tees: [{ name: " White ", lat: "12.9", lng: 74.9 }],
    green: { middle: { lat: 12.91, lng: 74.9 } },
    hazards: [{ type: "lava", lat: 12.905, lng: 74.9 }],
  });
  assert.ok(typeof h !== "string");
  assert.equal(h.tees[0].name, "White");
  assert.equal(h.green.front, null);
  assert.equal(h.hazards[0].type, "other");
  assert.equal(h.hazards[0].label, "Other");
  assert.match(parseHole({ hole: 19 }) as string, /1 to 18/);
  assert.match(parseHole({ hole: 1, tees: [{ lat: 200, lng: 0 }] }) as string, /tee/);
});

test("reading a course file", () => {
  const c = parseCourse({ version: 1, paceMinutes: 240, holes: [course[1], course[0]] });
  assert.ok(typeof c !== "string");
  assert.deepEqual(c.holes.map((h) => h.hole), [1, 2]);
  assert.equal(c.paceMinutes, 240);
  assert.match(parseCourse({ holes: [course[0], course[0]] }) as string, /twice/);
  assert.match(parseCourse([]) as string, /not a TeeSlot/);
  assert.match(parseCourse({ holes: [] }) as string, /no holes/);
});

test("which round a phone scorecard makes", () => {
  const s = (from: number, to: number) => Object.fromEntries(Array.from({ length: to - from + 1 }, (_, i) => [from + i, 4]));
  assert.deepEqual(cardRound({ date: "2026-12-12", scores: s(1, 18) }), { holes: 18, start: 1 });
  assert.deepEqual(cardRound({ date: "2026-12-12", scores: s(1, 9) }), { holes: 9, start: 1 });
  assert.deepEqual(cardRound({ date: "2026-12-12", scores: s(10, 18) }), { holes: 9, start: 10 });
  assert.equal(cardRound({ date: "2026-12-12", scores: s(1, 8) }), null);
});

test("compass bearing from tee to green", () => {
  near(bearing({ lat: 12.9, lng: 74.9 }, { lat: 12.91, lng: 74.9 }), 0, 0.01);
  near(bearing({ lat: 12.9, lng: 74.9 }, { lat: 12.9, lng: 74.91 }), 90, 0.01);
  near(bearing({ lat: 12.9, lng: 74.9 }, { lat: 12.89, lng: 74.9 }), 180, 0.01);
  near(bearing({ lat: 12.9, lng: 74.9 }, { lat: 12.9, lng: 74.89 }), 270, 0.01);
});

test("suggested club", () => {
  const yd = (y: number) => y * 0.9144;
  assert.equal(suggestClub(yd(150)), "7 iron");
  assert.equal(suggestClub(yd(152)), "7 iron"); // a few yards over still the same club
  assert.equal(suggestClub(yd(158)), "6 iron");
  assert.equal(suggestClub(yd(118)), "Pitching wedge");
  assert.equal(suggestClub(yd(400)), "Driver");
  assert.equal(suggestClub(yd(30)), "Chip or pitch");
  assert.equal(suggestClub(yd(8)), "Putter or chip");
  // A longer hitter (7 iron 170) takes less club.
  assert.equal(suggestClub(yd(150), 170), "9 iron");
  // A shorter hitter (7 iron 120) takes more.
  assert.equal(suggestClub(yd(150), 120), "5 wood");
  assert.equal(suggestClub(null), null);
  assert.equal(suggestClub(yd(150), 9999), "7 iron"); // silly setting ignored
});

test("my bag: suggested club from the clubs I carry", () => {
  const yd = (y: number) => y * 0.9144;
  const bag = defaultBag();
  assert.equal(clubFromBag(yd(150), bag), "7 iron");
  // Without a 7 iron in the bag, the next club up.
  const no7 = bag.map((c) => (c.name === "7 iron" ? { ...c, inBag: false } : c));
  assert.equal(clubFromBag(yd(150), no7), "6 iron");
  // A favourite within a few yards wins.
  const fav = bag.map((c) => (c.name === "6 iron" ? { ...c, fav: true } : c));
  assert.equal(clubFromBag(yd(154), bag), "7 iron");
  assert.equal(clubFromBag(yd(154), fav), "6 iron");
  // Own distances.
  const mine = bag.map((c) => (c.name === "8 iron" ? { ...c, yards: 155 } : c));
  assert.equal(clubFromBag(yd(152), mine), "7 iron");
  assert.equal(clubFromBag(yd(60), bag), "Lob wedge, part swing");
  assert.equal(clubFromBag(yd(150), bag.map((c) => ({ ...c, inBag: false }))), null);
});

test("my bag: reading what the phone sends", () => {
  const b = parseBag([{ name: "Driver", yards: "250", fav: true }, { name: "Bazooka", yards: 999 }, { name: "7 iron", yards: 5000 }]);
  assert.equal(b.length, defaultBag().length);
  const d = b.find((c) => c.name === "Driver")!;
  assert.deepEqual([d.yards, d.inBag, d.fav], [250, true, true]);
  assert.equal(b.find((c) => c.name === "7 iron")!.yards, 150); // silly number ignored
  assert.equal(b.find((c) => c.name === "3 wood")!.inBag, false); // not sent = not in the bag
  assert.deepEqual(parseBag(null), defaultBag());
});

test("my bag: every club on offer, 14 in the standard bag with the putter, old names still read", () => {
  const all = defaultBag();
  for (const n of ["Mini driver", "7 wood", "9 wood", "2 iron", "3 iron", "4 iron", "High-lob wedge", "Putter"])
    assert.ok(all.some((c) => c.name === n), n);
  assert.equal(bagCount(all), MAX_CLUBS);
  assert.equal(MAX_CLUBS, 14);
  // A bag saved before the full list: old names map across, and the putter is in.
  const old = parseBag([{ name: "Hybrid", yards: 185 }, { name: "Lob wedge", yards: 65, fav: true }]);
  assert.equal(old.find((c) => c.name === "4 hybrid")!.yards, 185);
  assert.equal(old.find((c) => c.name === "Lob wedge")!.fav, true);
  assert.equal(old.find((c) => c.name === "Putter")!.inBag, true);
  assert.equal(bagCount(old), 3);
  // The putter is never suggested for a full shot.
  assert.equal(clubFromBag(100, [{ name: "Putter", yards: 0, inBag: true, fav: false }]), null);
});

test("plays like: uphill longer, downhill shorter", () => {
  // 3 x 3 grid of 0.001 degree cells, rising 10 m per cell from west to east.
  const g = { west: 74.0, north: 13.0, step: 0.001, cols: 3, rows: 3, h: [0, 10, 20, 0, 10, 20, 0, 10, 20] };
  const w = { lat: 12.9985, lng: 74.0005 }, e = { lat: 12.9985, lng: 74.0025 };
  near(heightAt(g, w)!, 0, 0.01);
  near(heightAt(g, e)!, 20, 0.01);
  near(heightAt(g, { lat: 12.9985, lng: 74.0015 })!, 10, 0.01);
  assert.equal(heightAt(g, { lat: 10, lng: 10 }), null);
  near(playsLike(150, w, e, g)!.metres, 170, 0.01);
  near(playsLike(150, e, w, g)!.rise, -20, 0.01);
  assert.equal(playsLike(150, w, { lat: 12.9985, lng: 74.0006 }, g), null); // under 2 m: no change
  assert.equal(playsLike(150, w, e, null), null);
});

test("plays like: wind along the shot, head costs more than tail gives, across does nothing, capped", () => {
  const a = { lat: 12.9, lng: 74.9 };
  const n = { lat: 12.91, lng: 74.9 }; // due north
  const mph10 = { kmh: 16.09, fromDeg: 0 };
  near(windEffect(150, a, n, mph10), 15, 0.1); // into: +1% per mph
  near(windEffect(150, a, n, { ...mph10, fromDeg: 180 }), -7.5, 0.1); // helping: -0.5% per mph
  near(windEffect(150, a, n, { ...mph10, fromDeg: 90 }), 0, 0.01); // straight across
  near(windEffect(150, a, n, { kmh: 500, fromDeg: 0 }), 30, 0.01); // silly value capped at 20%
  assert.equal(windEffect(150, a, n, null), 0);
  const p = playsLike(150, a, n, null, mph10)!;
  near(p.metres, 165, 0.1);
  assert.equal(p.rise, 0);
  assert.equal(windWord(mph10, a, n), "Into you");
  assert.equal(windWord({ ...mph10, fromDeg: 40 }, a, n), "Into you");
  assert.equal(windWord({ ...mph10, fromDeg: 180 }, a, n), "Helping");
  assert.equal(windWord({ ...mph10, fromDeg: 90 }, a, n), "Right to left"); // from the east, playing north
  assert.equal(windWord({ ...mph10, fromDeg: 270 }, a, n), "Left to right");
  assert.equal(windWord({ kmh: 0, fromDeg: 300 }, a, n), "Left to right"); // never "Calm"
});

test("felt wind: half the forecast on an open hole, 35% on a sheltered one, gusts too, in whole mph", () => {
  const w = { kmh: 20, fromDeg: 270, gustKmh: 40, tempC: 30 };
  const open = feltWind(w)!;
  near(open.kmh, 10, 1e-9);
  near(open.gustKmh!, 20, 1e-9);
  assert.equal(open.fromDeg, 270);
  assert.equal(open.tempC, 30);
  near(feltWind(w, true)!.kmh, 7, 1e-9);
  assert.equal(feltWind(null), null);
  assert.equal(feltWind({ kmh: 20, fromDeg: 0 })!.gustKmh, null);
  // His afternoon complaint: 15 to 20 km/h forecast now shows 5 to 6 mph on an open hole.
  assert.equal(mph(feltWind({ kmh: 15, fromDeg: 0 })!.kmh), 5);
  assert.equal(mph(feltWind({ kmh: 20, fromDeg: 0 })!.kmh), 6);
  assert.equal(mph(0), 0);
});

test("gusts show only when strong: 15 mph or more and 7 mph above the steady wind", () => {
  assert.equal(strongGustMph(16, 40), 25); // 10 mph steady, gusts 25
  assert.equal(strongGustMph(16, 22), null); // gusts 14: not strong
  assert.equal(strongGustMph(32, 37), null); // 20 steady, gusts 23: only 3 more
  assert.equal(strongGustMph(10, null), null);
});

test("plays like: wedges and short irons feel the wind a quarter more, driver, woods and hybrids a quarter less", () => {
  const a = { lat: 12.9, lng: 74.9 };
  const n = { lat: 12.91, lng: 74.9 };
  const mph10 = { kmh: 16.09, fromDeg: 0 };
  assert.equal(windClubFactor("Pitching wedge"), 1.25);
  assert.equal(windClubFactor("Sand wedge, part swing"), 1.25);
  assert.equal(windClubFactor("8 iron"), 1.25);
  assert.equal(windClubFactor("9 iron"), 1.25);
  assert.equal(windClubFactor("7 iron"), 1);
  assert.equal(windClubFactor("Driver"), 0.75);
  assert.equal(windClubFactor("3 wood"), 0.75);
  assert.equal(windClubFactor("4 hybrid"), 0.75);
  assert.equal(windClubFactor(null), 1);
  near(windEffect(100, a, n, mph10, "Pitching wedge"), 12.5, 0.1); // 10 mph into: +12.5%
  near(windEffect(200, a, n, mph10, "Driver"), 15, 0.1); // +7.5%
  near(windEffect(150, a, n, { ...mph10, fromDeg: 180 }, "Driver"), -5.625, 0.1); // helping 0.5% x 0.75
  // The club is picked for the shot without wind, then the wind counted for that club.
  const bag = defaultBag(150); // 9 iron 130 yd, PW 120 yd
  const r = playsLikeWithClub(120 * 0.9144, a, n, null, mph10, bag);
  assert.ok(r.plays);
  near(r.plays!.wind, 120 * 0.9144 * 0.125, 0.2); // pitching wedge distance: +12.5% into 10 mph
  assert.equal(r.club, "8 iron"); // 135 yd plays: one more than the 9 iron
  const still = playsLikeWithClub(120 * 0.9144, a, n, null, null, bag);
  assert.equal(still.plays, null);
  assert.equal(still.club, "Pitching wedge");
});

test("recording the green middle on a walk moves front and back with it", () => {
  const tee = { name: "Blue", lat: 12.9275, lng: 74.8937 };
  const h = { hole: 1, tees: [tee], green: { front: null, middle: null, back: null }, hazards: [] };
  const mid = { lat: 12.9274, lng: 74.8962 };
  const g = greenFromMiddle(h, mid);
  assert.equal(Math.round(haversine(g.front!, mid)), 12);
  assert.equal(Math.round(haversine(g.back!, mid)), 12);
  assert.ok(haversine(tee, g.front!) < haversine(tee, g.back!));
  const moved = { lat: 12.9275, lng: 74.8963 };
  const g2 = greenFromMiddle({ ...h, green: g }, moved);
  assert.equal(Math.round(haversine(g2.front!, moved)), 12);
  assert.equal(g2.middle, moved);
});

test("off the course: a kilometre away counts as away, not live", () => {
  assert.equal(holeDistances(course[0], P(0, 1500), course).fromTee, true);
  assert.equal(holeDistances(course[0], P(0, 400), course).fromTee, false);
});

test("course walk: weak or far-away readings are not saved", () => {
  assert.equal(walkProblem(4, P(0, 10), course), null);
  assert.match(walkProblem(45, P(0, 10), course)!, /too weak \(±45 m\)/);
  assert.match(walkProblem(5, { lat: 12.97, lng: 77.59 }, course)!, /\d+ km from the course/);
  assert.match(walkProblem(5, P(0, 2500), course)!, /2\.\d km from the course/);
  // A new course with nothing on it yet: anywhere is fine.
  assert.equal(walkProblem(5, { lat: 12.97, lng: 77.59 }, []), null);
});

test("front and back follow the player round the green", () => {
  const h = course[0]; // green along north: front 335, middle 350, back 365 (30 m long, so 22.5 m wide)
  // From the fairway: the same as the dots.
  const fair = greenEdges(h, P(0, 200))!;
  near(fair.front, 135, 0.5);
  near(fair.back, 165, 0.5);
  // Slightly off line: still close to the dots.
  const off = greenEdges(h, P(20, 200))!;
  near(off.front, 136, 1.5);
  near(off.back, 166, 1.5);
  // From the right of the green, 40 m out: near and far edge across the green (11.25 m half width).
  const side = greenEdges(h, P(40, 350))!;
  near(side.front, 28.75, 0.5);
  near(side.back, 51.25, 0.5);
  // From behind the green: back is now the far (front) edge, not swapped.
  const behind = greenEdges(h, P(0, 400))!;
  near(behind.front, 35, 0.5);
  near(behind.back, 65, 0.5);
  assert.ok(behind.front < behind.back);
  // On the green: front is 0.
  assert.equal(greenEdges(h, P(0, 352))!.front, 0);
  // Missing dot: no edges, the screen falls back to the dots it has.
  assert.equal(greenEdges({ ...h, green: { ...h.green, back: null } }, P(0, 200)), null);
  const d = holeDistances(h, P(0, 400), course);
  near(d.front!, 35, 0.5);
  near(d.back!, 65, 0.5);
});

test("front and back: green with a short front half", () => {
  const h: HoleMap = { ...course[0], green: { front: P(0, 340), middle: P(0, 350), back: P(0, 370) } };
  const fair = greenEdges(h, P(0, 200))!;
  near(fair.front, 140, 0.5);
  near(fair.back, 170, 0.5);
  const behind = greenEdges(h, P(0, 420))!;
  near(behind.front, 50, 0.5);
  near(behind.back, 80, 0.5);
});

test("a club for the whole distance only when it can be reached", () => {
  const bag = [
    { name: "Driver", yards: 240, inBag: true, fav: false },
    { name: "7 iron", yards: 150, inBag: true, fav: false },
    { name: "Putter", yards: 0, inBag: true, fav: false },
  ] as never;
  assert.equal(inReach(240 * 0.9144, bag), true);
  assert.equal(inReach(243 * 0.9144, bag), true); // a few yards' grace
  assert.equal(inReach(429 * 0.9144, bag), false);
  assert.equal(inReach(null, bag), false);
  assert.equal(inReach(100, [] as never), false);
});

test("GPS bars from the phone's accuracy", () => {
  assert.equal(gpsBars(3), 4);
  assert.equal(gpsBars(8), 3);
  assert.equal(gpsBars(15), 2);
  assert.equal(gpsBars(40), 1);
  assert.equal(gpsBars(120), 0);
  assert.equal(gpsBars(null), 0);
});

test("reach arcs follow the distance left: long clubs from the tee, short ones near the green", () => {
  const bag = [
    { name: "Driver", yards: 240, inBag: true, fav: false },
    { name: "3 wood", yards: 220, inBag: true, fav: false },
    { name: "4 hybrid", yards: 195, inBag: true, fav: false },
    { name: "5 iron", yards: 180, inBag: true, fav: false },
    { name: "6 iron", yards: 165, inBag: true, fav: false },
    { name: "7 iron", yards: 150, inBag: true, fav: false },
    { name: "8 iron", yards: 140, inBag: true, fav: false },
    { name: "9 iron", yards: 130, inBag: true, fav: false },
    { name: "Pitching", yards: 120, inBag: true, fav: false },
    { name: "Sand", yards: 90, inBag: true, fav: false },
    { name: "Lob", yards: 70, inBag: true, fav: false },
    { name: "Chipper", yards: 20, inBag: true, fav: false },
    { name: "Putter", yards: 0, inBag: true, fav: false },
    { name: "2 iron", yards: 205, inBag: false, fav: false },
  ];
  const y = (n: number) => n * 0.9144;
  // On the tee (Nasir, 19 Dec): the driver and the next four longest, whatever the hole's length, par 3s too.
  assert.deepEqual(reachClubs(bag, y(400), true).map((c) => c.name), ["Driver", "3 wood", "4 hybrid", "5 iron", "6 iron"]);
  assert.deepEqual(reachClubs(bag, y(140), true).map((c) => c.name), ["Driver", "3 wood", "4 hybrid", "5 iron", "6 iron"]);
  // No driver in the bag: the longest club leads.
  assert.deepEqual(reachClubs(bag.filter((c) => c.name !== "Driver"), y(400), true).map((c) => c.name), ["3 wood", "4 hybrid", "5 iron", "6 iron", "7 iron"]);
  // Past the tee: the four longest that don't fly past the back of the green.
  assert.deepEqual(reachClubs(bag, y(250), false).map((c) => c.name), ["Driver", "3 wood", "4 hybrid", "5 iron"]);
  assert.deepEqual(reachClubs(bag, y(150), false).map((c) => c.name), ["7 iron", "8 iron", "9 iron", "Pitching"]);
  // Driver spread from Broadie's amateur study: about 5.5° for an 8 handicap, 7.9° for a 28 (both within 0.3°).
  const deg = (m: number, at: number) => (Math.atan(m / at) * 180) / Math.PI;
  near(deg(clubSpread("Driver", 200, 8), 200), 5.5, 0.3);
  near(deg(clubSpread("Driver", 200, 28), 200), 7.9, 0.3);
  // The driver spreads well beyond the 3 wood at their own distances, and a scratch player far less than a 24.
  assert.ok(clubSpread("Driver", y(230)) > 1.3 * clubSpread("3 wood", y(210)));
  assert.ok(clubSpread("7 iron", y(150), 24) > 1.4 * clubSpread("7 iron", y(150), 0));
  // Coned: each arc as wide as that club spreads, the driver widest and the wedges narrowest.
  const spread = reachClubs(bag, y(400), true).map((c) => c.spread);
  assert.ok(spread.every((v, i) => i === 0 || v <= spread[i - 1]));
  assert.ok(spread[0] > spread[spread.length - 1]);
  // 80 yd left: just the wedges that fit (the chipper is too short to draw).
  assert.deepEqual(reachClubs(bag, y(95), false).map((c) => c.name), ["Sand", "Lob"]);
  assert.deepEqual(reachClubs(bag, null, false), []);
});

test("club arcs cross the line of play where the club lands, round a dogleg too", () => {
  const o = { lat: 13, lng: 74 };
  const corner = offset(o, 0, 200); // 200 m north, then the hole turns east
  const green = offset(corner, 90, 200);
  const line = [o, corner, green];
  // Short of the corner: straight up the first leg.
  near(bearing(o, arcCentre(line, 150)!), 0, 0.5);
  // Past the corner: on the second leg, so the arc turns with the hole, and still that far from the start.
  const c = arcCentre(line, 250)!;
  near(haversine(o, c), 250, 0.5);
  assert.ok(bearing(o, c) > 10 && bearing(o, c) < 60);
  // Past the green: straight on towards the flag.
  near(haversine(o, arcCentre(line, 400)!), 400, 1);
  near(bearing(o, arcCentre(line, 400)!), 45, 1);
  assert.equal(arcCentre([o], 100), null);
});

test("holes measure from the player only on the hole being played", () => {
  const h = course[0];
  const p = P(0, 200);
  assert.equal(holeDistances(h, p, course).fromTee, false);
  assert.equal(holeDistances(h, p, course, true).fromTee, false);
  assert.equal(holeDistances(h, p, course, false).fromTee, true);
});

test("plays-like air: thinner air (hot, high, humid, low pressure) plays shorter; a standard day changes nothing", () => {
  const a = { lat: 13, lng: 74 }, b = { lat: 13.0013, lng: 74 };
  const calm = (tempC: number | null, humidity: number | null = 60, pressureHpa: number | null = 1013.25) => ({ kmh: 0, fromDeg: 0, tempC, humidity, pressureHpa });
  assert.equal(playsLike(150, a, b, null, calm(25)), null);
  near(airDensity(15, 0, 1013.25, 0), 1.225, 0.002); // the standard atmosphere
  // Under 2 yards on a 7 iron per 10°C.
  near(airEffect(137, calm(15), 0) / 0.9144, 1.7, 0.4);
  assert.ok(airEffect(137, calm(35), 0) < 0);
  // Higher up: about 2% further at 600 m (Shimoga) for a mid iron, more for a driver.
  const shimoga = -airEffect(137, calm(25), 600) / 137;
  assert.ok(shimoga > 0.018 && shimoga < 0.03, String(shimoga));
  assert.ok(-airEffect(210, calm(25), 600) / 210 > shimoga);
  // Humid air is a little thinner, low pressure too.
  assert.ok(airEffect(137, calm(25, 95), 0) < 0);
  assert.ok(airEffect(137, calm(25, 60, 995), 0) < 0);
  // Missing readings count as the standard day; silly ones are ignored.
  assert.equal(airEffect(137, null, null), 0);
  assert.equal(airEffect(137, calm(25, 60, 50), 0), 0);
  const cold = playsLike(200, a, b, null, calm(10))!;
  assert.ok(cold.metres > 200 && cold.air > 0 && cold.wind === 0);
});

test("group ahead: nearer the green on my hole, or on the next hole; never my own group", () => {
  // Hole 1 runs north from P(0,0) to the green at P(0,350); hole 2 is next.
  const me = P(0, 150);
  const on1 = { ...P(5, 280), hole: 1 }; // ahead on my hole
  const behind = { ...P(0, 60), hole: 1 }; // behind me
  const mate = { ...P(10, 160), hole: 1 }; // my group, within 40 m
  const on2 = { ...P(80, 100), hole: 2 };
  assert.equal(groupAhead(me, 1, course, [behind, mate]), null);
  const a = groupAhead(me, 1, course, [behind, mate, on1, on2])!;
  near(a.metres, 130, 1);
  assert.equal(a.hole, 1);
  assert.equal(groupAhead(me, 1, course, [on2])!.hole, 2);
  assert.equal(groupAhead(me, null, course, [on1]), null);
  // Hole 18's next hole is 1.
  assert.equal(groupAhead(P(0, 0), 18, course, [{ ...P(0, 200), hole: 1 }])!.hole, 1);
});

test("short club names for map labels", () => {
  assert.deepEqual(
    ["Driver", "3 wood", "4 hybrid", "5 iron", "Pitching wedge", "Gap wedge", "52° wedge", "Sand wedge", "Lob wedge", "Mini driver"].map(clubShort),
    ["Dr", "3W", "4H", "5i", "PW", "GW", "52°", "SW", "LW", "MD"],
  );
});

test("today's flag sits halfway between the middle and the front or back dot; nothing set means the middle as before", async () => {
  const { flagPoint, haversine, greenMiddle } = await import("../src/lib/course");
  const hole = {
    hole: 1,
    tees: [{ name: "Blue", lat: 12.9, lng: 74.9 }],
    green: { front: { lat: 12.9020, lng: 74.9 }, middle: { lat: 12.9022, lng: 74.9 }, back: { lat: 12.9024, lng: 74.9 } },
    hazards: [],
  } as unknown as Parameters<typeof flagPoint>[0];
  const mid = greenMiddle(hole)!;
  assert.equal(flagPoint(hole, null), null);
  assert.deepEqual(flagPoint(hole, "middle"), mid);
  const front = flagPoint(hole, "front")!;
  const back = flagPoint(hole, "back")!;
  const tee = hole.tees[0];
  assert.ok(haversine(tee, front) < haversine(tee, mid) && haversine(tee, mid) < haversine(tee, back));
  assert.ok(Math.abs(haversine(front, mid) - haversine(hole.green.front!, mid) / 2) < 0.5);
  // A green without a front dot: no flag point, so distances stay to the middle.
  const noFront = { ...hole, green: { middle: mid, back: hole.green.back } } as typeof hole;
  assert.equal(flagPoint(noFront, "front"), null);
});

test("typical bag scales with handicap", async () => {
  const { typicalBag } = await import("../src/lib/course");
  const seven = (h: number | null) => typicalBag(h).find((c) => c.name === "7 iron")!.yards;
  assert.equal(seven(0), 168);
  assert.equal(seven(28), 126);
  assert.ok(seven(10) > seven(20));
  assert.equal(seven(null), 150);
});
