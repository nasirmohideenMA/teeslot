import { test } from "node:test";
import assert from "node:assert/strict";
import { distanceToHole, greenMiddle, haversine, holeDistances, offset, bearing, reachedHole, type HoleMap, type LatLng } from "../src/lib/course";
import { findHole, followHole, holeLength, leastMinutes, looksOn, startTrack, type Track } from "../src/lib/hole-tracker";
import { PILIKULA } from "./fixtures/pilikula";

const H = (n: number) => PILIKULA.find((h) => h.hole === n)!;
const ALL = Array.from({ length: 18 }, (_, i) => i + 1);
const MIN = 60_000;

/** The line of play of a hole from a tee: tee, dogleg corners, middle of the green. */
function path(h: HoleMap, tee = 0): LatLng[] {
  const g = greenMiddle(h)!;
  const corners = h.hazards.filter((z) => z.type === "dogleg").sort((a, b) => haversine(b, g) - haversine(a, g));
  return [h.tees[tee], ...corners, g];
}
/** A spot a fraction of the way down a hole (0 the tee, 1 the green), `side` metres right of the line. */
function spot(n: number, f: number, side = 0, tee = 0): LatLng {
  const pts = path(H(n), tee);
  const lens = pts.slice(1).map((q, i) => haversine(pts[i], q));
  let left = f * lens.reduce((a, b) => a + b, 0);
  for (let i = 0; i < lens.length; i++) {
    if (left <= lens[i] || i === lens.length - 1) {
      const t = lens[i] ? left / lens[i] : 0;
      const q = { lat: pts[i].lat + (pts[i + 1].lat - pts[i].lat) * t, lng: pts[i].lng + (pts[i + 1].lng - pts[i].lng) * t };
      return side ? offset(q, bearing(pts[i], pts[i + 1]) + 90, side) : q;
    }
    left -= lens[i];
  }
  return pts[pts.length - 1];
}

/** A repeatable stream of numbers between -1 and 1. */
function noise(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return (s / 0xffffffff) * 2 - 1;
  };
}

type Step = { t: number; p: LatLng; hole: number; phase: "tee" | "play" | "green" | "walk"; next: number | null };

/**
 * A whole round on foot, a position every five seconds: wait on each tee, play down the hole in shots that finish
 * up to `wild` metres off the line, putt out, walk to the next tee. Positions carry a few metres of GPS error.
 */
function walkRound(order: number[], o: { tee?: number; wild?: number; seed?: number; slow?: number } = {}): Step[] {
  const rnd = noise(o.seed ?? 1);
  const wild = o.wild ?? 18;
  const slow = o.slow ?? 1;
  const out: Step[] = [];
  let t = 0;
  let here: LatLng | null = null;
  const jitter = (p: LatLng): LatLng => offset(offset(p, 0, rnd() * 4), 90, rnd() * 4);
  const emit = (p: LatLng, hole: number, phase: Step["phase"], next: number | null) => out.push({ t, p: jitter(p), hole, phase, next });
  const stand = (p: LatLng, minutes: number, hole: number, phase: Step["phase"], next: number | null) => {
    for (let s = 0; s < minutes * 60 * slow; s += 5) {
      emit(p, hole, phase, next);
      t += 5000;
    }
    here = p;
  };
  const walk = (to: LatLng, hole: number, phase: Step["phase"], next: number | null) => {
    const from = here ?? to;
    const d = haversine(from, to);
    const steps = Math.max(1, Math.round((d / 80) * 12 * slow)); // 80 metres a minute, a position every 5 s
    for (let i = 1; i <= steps; i++) {
      emit({ lat: from.lat + ((to.lat - from.lat) * i) / steps, lng: from.lng + ((to.lng - from.lng) * i) / steps }, hole, phase, next);
      t += 5000;
    }
    here = to;
  };
  order.forEach((n, i) => {
    const next = order[i + 1] ?? null;
    const h = H(n);
    const len = holeLength(h);
    const tee = h.tees[Math.min(o.tee ?? 0, h.tees.length - 1)];
    if (here) walk(tee, order[i - 1], "walk", n);
    stand(tee, 1.5, n, "tee", next);
    const shots = len < 230 ? [1] : len < 420 ? [0.58, 1] : [0.45, 0.8, 1];
    for (const f of shots) {
      if (f < 1) {
        walk(spot(n, f, rnd() * wild, 0), n, "play", next);
        stand(here!, 0.8, n, "play", next);
      } else {
        walk(offset(greenMiddle(h)!, rnd() * 180, 5), n, "green", next);
        stand(here!, 2.5, n, "green", next);
      }
    }
  });
  return out;
}

/** Follow a round, looking at the phone only on the steps `looks` picks. Returns where the phone got the hole wrong. */
function follow(steps: Step[], order: number[], looks: (s: Step, i: number) => boolean, loop = false, start: Track | null = null) {
  let track = start;
  const wrong: string[] = [];
  let seen = 0;
  steps.forEach((s, i) => {
    if (!looks(s, i)) return;
    track = followHole(PILIKULA, order, track, s.p, s.t, loop);
    seen++;
    // Walking from a green to the next tee, either hole is right; so it is a few steps off a tee that stands beside
    // the last green.
    const before = order[order.indexOf(s.hole) - 1];
    const ok =
      track?.hole === s.hole ||
      ((s.phase === "walk" || s.phase === "green") && track?.hole === s.next) ||
      (s.phase === "play" && before != null && track?.hole === before && haversine(s.p, greenMiddle(H(before))!) <= 45);
    if (!ok) wrong.push(`${Math.round(s.t / MIN)} min, hole ${s.hole} (${s.phase}): phone says ${track?.hole ?? "none"}`);
  });
  return { wrong, seen, last: track as Track | null };
}

test("the fixture is the course the rules were tuned on", () => {
  assert.equal(PILIKULA.length, 18);
  // Front-nine holes and their back-nine twins share a tee: only the order of play tells them apart.
  assert.ok(haversine(H(1).tees[0], H(10).tees[0]) < 15);
  assert.ok(haversine(H(7).tees[0], H(16).tees[0]) < 15);
});

test("first look: the tee you stand on, else the fairway you stand on; shared tees and fairways go to the hole played first", () => {
  assert.equal(findHole(PILIKULA, ALL, H(1).tees[0]), 1);
  assert.equal(findHole(PILIKULA, ALL, H(3).tees[0]), 3);
  assert.equal(findHole(PILIKULA, ALL, spot(5, 0.5)), 5);
  assert.equal(findHole(PILIKULA, ALL, spot(10, 0.5)), 1); // the 1st and 10th share a fairway
  // A round that starts on the 10th
  const from10 = [...ALL.slice(9), ...ALL.slice(0, 9)];
  assert.equal(findHole(PILIKULA, from10, H(10).tees[0]), 10);
  assert.equal(findHole(PILIKULA, from10, spot(10, 0.5)), 10);
  // Only the holes of the round count: a back nine never shows a front-nine hole.
  assert.equal(findHole(PILIKULA, ALL.slice(9), spot(3, 0.4)), 12);
  // Nowhere near a hole (the road outside)
  assert.equal(findHole(PILIKULA, ALL, offset(H(1).tees[0], 320, 400)), null);
});

test("a whole round with the phone always on: the hole follows the player, no score needed", () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    const steps = walkRound(ALL, { seed });
    const r = follow(steps, ALL, () => true, true);
    assert.deepEqual(r.wrong, [], `seed ${seed}`);
    assert.equal(r.last?.hole, 18);
  }
});

test("a whole round, phone out only on each tee and once on each fairway", () => {
  for (const seed of [11, 12, 13]) {
    const steps = walkRound(ALL, { seed });
    // The first look on each tee, and one look when standing at the ball.
    const firsts = new Set<number>();
    let last = "";
    steps.forEach((s, i) => {
      const key = `${s.hole}:${s.phase}`;
      if (key !== last && (s.phase === "tee" || s.phase === "play")) firsts.add(i + 3);
      last = key;
    });
    const r = follow(steps, ALL, (_, i) => firsts.has(i), true);
    assert.ok(r.seen >= 30);
    assert.deepEqual(r.wrong, [], `seed ${seed}`);
  }
});

test("a whole round, phone out only for the shot to the green (never on a tee)", () => {
  for (const seed of [21, 22, 23]) {
    const steps = walkRound(ALL, { seed });
    const looks = new Set<number>();
    let last = "";
    steps.forEach((s, i) => {
      const key = `${s.hole}:${s.phase}`;
      // The par 3s are looked at on the tee; the rest at the ball in the fairway.
      const short = holeLength(H(s.hole)) < 230;
      if (key !== last && (short ? s.phase === "tee" : s.phase === "play")) looks.add(i + 6);
      last = key;
    });
    const r = follow(steps, ALL, (_, i) => looks.has(i), true);
    assert.ok(r.seen >= 18);
    assert.deepEqual(r.wrong, [], `seed ${seed}`);
  }
});

test("a round started on the 3rd, the front nine first, then the back nine", () => {
  const order = [3, 4, 5, 6, 7, 8, 9, 1, 2, 10, 11, 12, 13, 14, 15, 16, 17, 18];
  const steps = walkRound(order, { seed: 31 });
  const r = follow(steps, order, () => true, false, startTrack(PILIKULA, 3, null, 0));
  assert.deepEqual(r.wrong, []);
  assert.equal(r.last?.hole, 18);
});

test("a round from the red tees", () => {
  const steps = walkRound(ALL, { seed: 41, tee: 1 });
  const r = follow(steps, ALL, () => true, true);
  assert.deepEqual(r.wrong, []);
});

test("a slow four-ball is followed the same", () => {
  const steps = walkRound(ALL, { seed: 51, slow: 1.5 });
  const r = follow(steps, ALL, (_, i) => i % 6 === 0, true);
  assert.deepEqual(r.wrong, []);
});

test("a ball on the next fairway: still playing your own hole", () => {
  // On the 4th tee, then at a tee shot hit onto the 5th fairway, three and five minutes later.
  let t = followHole(PILIKULA, ALL, null, H(4).tees[0], 0, true)!;
  assert.equal(t.hole, 4);
  const on5th = spot(5, 0.55);
  assert.ok(distanceToHole(H(5), on5th) + 20 < distanceToHole(H(4), on5th));
  t = followHole(PILIKULA, ALL, t, on5th, 3 * MIN, true)!;
  assert.equal(t.hole, 4);
  t = followHole(PILIKULA, ALL, t, on5th, 5 * MIN, true)!;
  assert.equal(t.hole, 4);
  // With the phone on all the way, however long the hole takes.
  let w = startTrack(PILIKULA, 4, H(4).tees[0], 0);
  for (let i = 1; i <= 40; i++) {
    const f = i / 40;
    const p = { lat: H(4).tees[0].lat + (on5th.lat - H(4).tees[0].lat) * f, lng: H(4).tees[0].lng + (on5th.lng - H(4).tees[0].lng) * f };
    w = followHole(PILIKULA, ALL, w, p, i * 30_000, true)!;
    assert.equal(w.hole, 4);
  }
  w = followHole(PILIKULA, ALL, w, on5th, 25 * MIN, true)!;
  assert.equal(w.hole, 4, "seen coming nearer the 4th green all the way: not on the 5th");
});

test("phone away since the last fairway: the next look is on the next hole", () => {
  let t = followHole(PILIKULA, ALL, null, spot(4, 0.6), 0, true)!;
  assert.equal(t.hole, 4);
  t = followHole(PILIKULA, ALL, t, spot(5, 0.55), 12 * MIN, true)!;
  assert.equal(t.hole, 5);
  // Two holes on without a look: the 7th, not its back-nine twin the 16th.
  t = followHole(PILIKULA, ALL, t, spot(7, 0.5), 40 * MIN, true)!;
  assert.equal(t.hole, 7);
});

test("the turn: after the 9th comes the 10th, though the 1st shares its tee and fairway", () => {
  let t = startTrack(PILIKULA, 9, spot(9, 0.5), 0);
  t = followHole(PILIKULA, ALL, t, spot(9, 1), 6 * MIN, true)!;
  assert.equal(t.hole, 9);
  t = followHole(PILIKULA, ALL, t, H(10).tees[0], 10 * MIN, true)!;
  assert.equal(t.hole, 10);
  // Or never looked at on the tee: first seen on the fairway.
  let u = startTrack(PILIKULA, 9, spot(9, 0.5), 0);
  u = followHole(PILIKULA, ALL, u, spot(10, 0.5), 16 * MIN, true)!;
  assert.equal(u.hole, 10);
});

test("phone away for a whole nine: the same fairway is now the back-nine hole", () => {
  let t = followHole(PILIKULA, ALL, null, H(1).tees[0], 0, true)!;
  assert.equal(t.hole, 1);
  // Waiting to start for an hour is still the 1st.
  assert.equal(followHole(PILIKULA, ALL, t, spot(1, 0.5), 60 * MIN, true)!.hole, 1);
  // Two hours ten later on the same fairway: the 10th.
  t = followHole(PILIKULA, ALL, t, spot(10, 0.5), 130 * MIN, true)!;
  assert.equal(t.hole, 10);
  // From the 2nd, two hours later on the 3rd and 12th's fairway: the 12th.
  let u = startTrack(PILIKULA, 2, spot(2, 0.5), 0);
  u = followHole(PILIKULA, ALL, u, spot(12, 0.4), 135 * MIN, true)!;
  assert.equal(u.hole, 12);
});

test("the 15th and 16th tees stand side by side: the 16th only after the 15th is played", () => {
  assert.ok(haversine(H(15).tees[0], H(16).tees[0]) < 25);
  let t = startTrack(PILIKULA, 15, H(15).tees[0], 0);
  // Waiting on the 15th tee, the reading wandering towards the 16th tee.
  for (let m = 1; m <= 4; m++) {
    t = followHole(PILIKULA, ALL, t, offset(H(15).tees[0], bearing(H(15).tees[0], H(16).tees[0]), 6), m * MIN, true)!;
    assert.equal(t.hole, 15);
  }
  // Seen on the green, then back at the 16th tee.
  t = followHole(PILIKULA, ALL, t, greenMiddle(H(15))!, 6 * MIN, true)!;
  assert.equal(t.hole, 15);
  t = followHole(PILIKULA, ALL, t, H(16).tees[0], 9 * MIN, true)!;
  assert.equal(t.hole, 16);
});

test("a nine-hole card ends on its last hole; a card's order is followed", () => {
  const front = ALL.slice(0, 9);
  let t = startTrack(PILIKULA, 9, spot(9, 0.9), 0);
  t = followHole(PILIKULA, front, t, H(10).tees[0], 8 * MIN)!;
  assert.equal(t.hole, 9, "the round has no 10th");
  // A shotgun start on the 7th runs straight on: 7, 8, 9, 10...
  const shotgun = [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 1, 2, 3, 4, 5, 6];
  let s = startTrack(PILIKULA, 7, H(7).tees[0], 0);
  s = followHole(PILIKULA, shotgun, s, H(8).tees[0], 13 * MIN)!;
  assert.equal(s.hole, 8);
});

test("turning to a hole yourself: yours when you stand on it, a look ahead when you don't", () => {
  const onFourth = spot(4, 0.5);
  assert.equal(looksOn(PILIKULA, 5, 4, onFourth), false, "looking ahead at the 5th from the 4th fairway");
  assert.equal(looksOn(PILIKULA, 13, 4, onFourth), true, "the 13th shares the 4th's fairway");
  assert.equal(looksOn(PILIKULA, 5, 4, spot(5, 0.5)), true, "standing on the 5th fairway");
  assert.equal(looksOn(PILIKULA, 10, 1, H(1).tees[0]), true, "the 10th from the shared tee");
  assert.equal(looksOn(PILIKULA, 8, null, H(1).tees[0]), false);
});

test("distances: from the tee until you reach it, then from where you stand, even from the next fairway", () => {
  const h = H(4);
  const walkingUp = offset(h.tees[0], bearing(h.tees[0], path(h)[1]) + 180, 60); // 60 m behind the tee
  assert.equal(reachedHole(h, walkingUp), false);
  assert.equal(holeDistances(h, walkingUp, PILIKULA, true).fromTee, true);
  assert.equal(reachedHole(h, h.tees[0]), true);
  assert.equal(reachedHole(h, h.tees[1]), true, "the red tee counts");
  const second = spot(4, 0.5);
  const d = holeDistances(h, second, PILIKULA, true);
  assert.equal(d.fromTee, false);
  assert.ok(Math.abs(d.middle! - haversine(second, greenMiddle(h)!)) < 1);
  // A ball on the 5th fairway is still measured to the 4th green.
  assert.equal(holeDistances(h, spot(5, 0.5), PILIKULA, true).fromTee, false);
  // Any other hole: from its tee.
  assert.equal(holeDistances(H(5), second, PILIKULA, false).fromTee, true);
});

test("how soon the next hole can be reached grows with the hole", () => {
  assert.ok(leastMinutes(115) < leastMinutes(465));
  assert.ok(leastMinutes(115) >= 6 && leastMinutes(465) <= 12);
});

test("opened beside the 9th green on the way to the 1st tee: no hole yet, then the 1st on its tee", () => {
  // Past the back of the 9th green, as from a clubhouse beside it: no yardage is wanted there, and no "Hole 9".
  const g = greenMiddle(H(9))!;
  const by = offset(g, bearing(path(H(9)).at(-2)!, g), 25);
  assert.ok(distanceToHole(H(9), by) < 60 && H(1).tees.every((x) => haversine(x, by) > 30));
  assert.equal(followHole(PILIKULA, ALL, null, by, 0, true), null);
  // The 1st tee (which is the 10th tee too): the round starts on the 1st.
  const t = followHole(PILIKULA, ALL, null, H(1).tees[0], 24 * MIN, true)!;
  assert.equal(t.hole, 1);
  assert.equal(t.sure, true);
});

test("a first guess on a shared fairway is put right on the green: each twin has its own", () => {
  // First opened on the fairway the 4th and 13th share: the 4th is the guess. They are really on the 13th.
  let t = followHole(PILIKULA, ALL, null, spot(13, 0.5), 0, true)!;
  assert.equal(t.hole, 4);
  assert.equal(t.sure, false, "only a guess");
  assert.ok(haversine(greenMiddle(H(13))!, greenMiddle(H(4))!) > 25);
  t = followHole(PILIKULA, ALL, t, greenMiddle(H(13))!, 4 * MIN, true)!;
  assert.equal(t.hole, 13, "putting on the 13th green");
  assert.equal(t.sure, true);
  t = followHole(PILIKULA, ALL, t, H(14).tees[0], 7 * MIN, true)!;
  assert.equal(t.hole, 14);
  // A hole the player is surely on is never swapped for its twin this way (a ball on the wrong green).
  let s = startTrack(PILIKULA, 4, spot(4, 0.5), 0);
  s = followHole(PILIKULA, ALL, s, greenMiddle(H(13))!, 4 * MIN, true)!;
  assert.equal(s.hole, 4);
});

test("back in the afternoon after a morning round: the 1st tee starts afresh", () => {
  let t = startTrack(PILIKULA, 12, spot(12, 0.5), 0);
  t = followHole(PILIKULA, ALL, t, H(1).tees[0], 240 * MIN, true)!;
  assert.equal(t.hole, 1);
});

test("first opened halfway down the 9th: played out, then the same tee is the 10th", () => {
  let t = followHole(PILIKULA, ALL, null, spot(9, 0.45), 0, true)!;
  assert.equal(t.hole, 9);
  t = followHole(PILIKULA, ALL, t, spot(9, 0.8), 3 * MIN, true)!;
  t = followHole(PILIKULA, ALL, t, greenMiddle(H(9))!, 6 * MIN, true)!;
  assert.equal(t.hole, 9);
  t = followHole(PILIKULA, ALL, t, H(10).tees[0], 10 * MIN, true)!;
  assert.equal(t.hole, 10);
});

test("a stop at the clubhouse after nine: the 10th afterwards", () => {
  const steps = walkRound(ALL.slice(0, 9), { seed: 61 });
  const r = follow(steps, ALL, () => true, true);
  assert.deepEqual(r.wrong, []);
  let t = r.last!;
  const end = steps.at(-1)!.t;
  const g = greenMiddle(H(9))!;
  const club = offset(g, bearing(path(H(9)).at(-2)!, g), 70);
  for (let m = 1; m <= 25; m++) t = followHole(PILIKULA, ALL, t, club, end + m * MIN, true)!;
  t = followHole(PILIKULA, ALL, t, H(10).tees[0], end + 28 * MIN, true)!;
  assert.equal(t.hole, 10);
});

test("a ball on the next fairway, looked at again from the same spot much later: still your own hole", () => {
  let t = startTrack(PILIKULA, 4, H(4).tees[0], 0);
  const on5th = spot(5, 0.55);
  t = followHole(PILIKULA, ALL, t, on5th, 4 * MIN, true)!;
  assert.equal(t.hole, 4);
  t = followHole(PILIKULA, ALL, t, offset(on5th, 40, 6), 16 * MIN, true)!;
  assert.equal(t.hole, 4, "nobody finishes a hole without moving");
});

test("skipping holes: a while on a tee out of turn, and the phone goes with you", () => {
  // From the 2nd green straight to the 8th tee.
  let t = startTrack(PILIKULA, 2, spot(2, 0.6), 0);
  t = followHole(PILIKULA, ALL, t, greenMiddle(H(2))!, 4 * MIN, true)!;
  const tee = H(8).tees[0];
  assert.ok(distanceToHole(H(2), tee) > 60);
  t = followHole(PILIKULA, ALL, t, tee, 9 * MIN, true)!;
  assert.equal(t.hole, 2, "one look could be a walk past");
  t = followHole(PILIKULA, ALL, t, tee, 9 * MIN + 20_000, true)!;
  assert.equal(t.hole, 2);
  t = followHole(PILIKULA, ALL, t, tee, 10 * MIN, true)!;
  assert.equal(t.hole, 8);
  // Or one look on the tee and the next from its fairway.
  let u = startTrack(PILIKULA, 2, spot(2, 0.6), 0);
  u = followHole(PILIKULA, ALL, u, greenMiddle(H(2))!, 4 * MIN, true)!;
  u = followHole(PILIKULA, ALL, u, tee, 9 * MIN, true)!;
  u = followHole(PILIKULA, ALL, u, spot(8, 0.5), 13 * MIN, true)!;
  assert.equal(u.hole, 8);
});

test("a second round the same day carries on from the 18th to the 1st", () => {
  let t = startTrack(PILIKULA, 18, spot(18, 0.7), 0);
  t = followHole(PILIKULA, ALL, t, greenMiddle(H(18))!, 4 * MIN, true)!;
  t = followHole(PILIKULA, ALL, t, H(1).tees[0], 30 * MIN, true)!;
  assert.equal(t.hole, 1);
  // With a card of 18 the round is over: it stays on the 18th.
  let c = startTrack(PILIKULA, 18, greenMiddle(H(18))!, 0);
  c = followHole(PILIKULA, ALL, c, H(1).tees[0], 30 * MIN)!;
  assert.equal(c.hole, 18);
});

test("many rounds, however the phone is used: never the wrong hole", () => {
  for (let seed = 100; seed < 130; seed++) {
    const steps = walkRound(ALL, { seed, wild: 25 });
    const every = seed % 3 === 0 ? 1 : seed % 3 === 1 ? 12 : 36; // always on, every minute, every three minutes
    const r = follow(steps, ALL, (_, i) => i % every === 0, true);
    assert.deepEqual(r.wrong, [], `seed ${seed}, a look every ${every * 5} s`);
  }
});
