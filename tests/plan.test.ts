import { test } from "node:test";
import assert from "node:assert/strict";
import { autoPoints, lineLength, makePlan, playLine, pointOnLine } from "../src/lib/plan";
import { defaultBag, haversine, type HoleMap } from "../src/lib/course";

// A straight hole running north: 1 m is about 0.000009 degrees of latitude.
const north = (m: number) => ({ lat: 12.9 + m * 0.0000089932, lng: 74.9 });
const hole = (len: number, extra: Partial<HoleMap> = {}): HoleMap => ({
  hole: 3,
  tees: [{ ...north(0), name: "Blue" }],
  green: { front: north(len - 10), middle: north(len), back: north(len + 10) },
  hazards: [],
  ...extra,
});
const yd = (y: number) => y * 0.9144;
const near = (a: number, b: number, tol = 3) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);

test("plan: par 5 gets two points, par 4 one, par 3 none", () => {
  const bag = defaultBag(); // driver 230, 3 wood 210
  const h5 = hole(yd(520));
  const p5 = makePlan({ hole: h5, par: 5, origin: h5.tees[0], fromTee: true, bag, heights: null, saved: null })!;
  assert.equal(p5.points.length, 2);
  near(haversine(h5.tees[0], p5.points[0]), yd(230));
  near(haversine(p5.points[0], p5.points[1]), yd(210)); // no driver off the fairway
  assert.equal(p5.shots.length, 3);
  assert.equal(p5.shots[0].club, "Driver");
  assert.ok(p5.shots[2].green);
  near(p5.shots[2].metres, yd(80));
  // A shorter par 5 lays up to leave a full lob wedge (70 yd) instead of a 33 yd half shot.
  const h473 = hole(yd(473));
  const lay = makePlan({ hole: h473, par: 5, origin: h473.tees[0], fromTee: true, bag, heights: null, saved: null })!;
  assert.equal(lay.points.length, 2);
  near(lay.shots[2].metres, yd(70));
  assert.equal(lay.shots[2].club, "Lob wedge");
  // A short par 4 still takes the driver when it leaves a full wedge (68 yd).
  const h298 = hole(yd(298));
  near(makePlan({ hole: h298, par: 4, origin: h298.tees[0], fromTee: true, bag, heights: null, saved: null })!.shots[0].metres, yd(230));

  const h4 = hole(yd(400));
  assert.equal(makePlan({ hole: h4, par: 4, origin: h4.tees[0], fromTee: true, bag, heights: null, saved: null })!.points.length, 1);
  const h3 = hole(yd(180));
  assert.equal(makePlan({ hole: h3, par: 3, origin: h3.tees[0], fromTee: true, bag, heights: null, saved: null }), null);
});

test("plan: stops when the green is in reach, and is empty with an empty bag", () => {
  const short4 = hole(yd(220)); // driver reaches
  assert.equal(makePlan({ hole: short4, par: 4, origin: short4.tees[0], fromTee: true, bag: defaultBag(), heights: null, saved: null }), null);
  const h = hole(yd(520));
  assert.deepEqual(autoPoints(5, playLine(h, h.tees[0])!, defaultBag().map((c) => ({ ...c, inBag: false })), true), []);
});

test("plan: updates from where the player stands, and follows a dogleg", () => {
  const h = hole(yd(520));
  // After a drive of 240 yd one point is left: 3 wood towards 450.
  const p = makePlan({ hole: h, par: 5, origin: north(yd(240)), fromTee: false, bag: defaultBag(), heights: null, saved: null })!;
  assert.equal(p.points.length, 1);
  near(haversine(north(yd(240)), p.points[0]), yd(210));
  // A dogleg marker ahead bends the line; one already passed is ignored.
  const bend = { lat: north(300).lat, lng: 74.9015, type: "dogleg" as const, label: "Corner" };
  const line = playLine({ ...h, hazards: [bend] }, h.tees[0])!;
  assert.equal(line.length, 3);
  assert.ok(lineLength(line) > haversine(h.tees[0], h.green.middle!));
  assert.equal(playLine({ ...h, hazards: [bend] }, north(400))!.length, 2);
  near(haversine(pointOnLine([north(0), north(100)], 40), north(0)), 40, 0.5);
});

test("plan: the player's own points are used while still ahead", () => {
  const h = hole(yd(520));
  const mine = [north(yd(200)), north(yd(400))];
  const p = makePlan({ hole: h, par: 5, origin: h.tees[0], fromTee: true, bag: defaultBag(), heights: null, saved: mine })!;
  assert.ok(p.custom);
  near(p.shots[0].metres, yd(200));
  // Past the first point, only the second is left.
  const later = makePlan({ hole: h, par: 5, origin: north(yd(250)), fromTee: false, bag: defaultBag(), heights: null, saved: mine })!;
  assert.equal(later.points.length, 1);
  near(later.shots[0].metres, yd(150));
});

test("plan: a headwind shortens the points, plays-like shows the wind", () => {
  const h = hole(yd(520));
  const calm = makePlan({ hole: h, par: 5, origin: h.tees[0], fromTee: true, bag: defaultBag(), heights: null, saved: null })!;
  // 16 km/h (10 mph) from the north, straight into a hole running north: a driver feels a quarter less wind, so 7.5% shorter.
  const into = makePlan({ hole: h, par: 5, origin: h.tees[0], fromTee: true, bag: defaultBag(), heights: null, saved: null, wind: { kmh: 16.09, fromDeg: 0 } })!;
  near(haversine(h.tees[0], into.points[0]), haversine(h.tees[0], calm.points[0]) * 0.925, 2);
  assert.ok(into.shots[0].plays && into.shots[0].plays.wind > 0);
});

test("plan: an extra shot lays up to leave the set approach, with the shots before it evenly spaced", () => {
  const bag = defaultBag();
  const h4 = hole(yd(400));
  const p = makePlan({ hole: h4, par: 4, origin: h4.tees[0], fromTee: true, bag, heights: null, saved: null, extra: 1 })!;
  assert.equal(p.points.length, 2);
  near(p.shots[2].metres, yd(100)); // leaves 100 yd
  near(p.shots[0].metres, yd(150));
  near(p.shots[1].metres, yd(150));
  // A different approach distance (80 yd), and two extra shots on a par 5.
  const h5 = hole(yd(520));
  const p5 = makePlan({ hole: h5, par: 5, origin: h5.tees[0], fromTee: true, bag, heights: null, saved: null, extra: 2, approach: yd(80) })!;
  assert.equal(p5.points.length, 4);
  near(p5.shots[4].metres, yd(80));
  near(p5.shots[0].metres, yd(110));
  // Par 3s too: one lay-up point when a shot is added, none otherwise.
  const h3 = hole(yd(190));
  assert.equal(makePlan({ hole: h3, par: 3, origin: h3.tees[0], fromTee: true, bag, heights: null, saved: null }), null);
  const p3 = makePlan({ hole: h3, par: 3, origin: h3.tees[0], fromTee: true, bag, heights: null, saved: null, extra: 1 })!;
  assert.equal(p3.points.length, 1);
  near(p3.shots[1].metres, yd(100));
  // Too short to lay up (closer than the approach): no extra point.
  const h3s = hole(yd(90));
  assert.equal(makePlan({ hole: h3s, par: 3, origin: h3s.tees[0], fromTee: true, bag, heights: null, saved: null, extra: 1 }), null);
});

test("plan: a press near the line snaps onto it, far off it does nothing", async () => {
  const { snapToLine } = await import("../src/lib/plan");
  const path = [north(0), north(300)];
  const off = { lat: north(150).lat, lng: 74.9 + 15 / (111_320 * Math.cos((12.9 * Math.PI) / 180)) }; // 15 m to the side
  const q = snapToLine(path, off)!;
  near(haversine(path[0], q), 150, 1);
  near(haversine(q, off), 15, 1);
  const far = { lat: north(150).lat, lng: 74.9 + 60 / (111_320 * Math.cos((12.9 * Math.PI) / 180)) };
  assert.equal(snapToLine(path, far), null);
});
