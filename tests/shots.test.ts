import { test } from "node:test";
import assert from "node:assert/strict";
import { offset, type HoleMap } from "../src/lib/course";
import { atTee, clubStats, median, shotMetres } from "../src/lib/shots";

const tee = { lat: 12.9, lng: 74.9, name: "Blue" };
const hole: HoleMap = { hole: 1, tees: [tee], green: { front: null, middle: offset(tee, 0, 350), back: null }, hazards: [] };
const fix = (p: { lat: number; lng: number }, accuracy = 5) => ({ ...p, accuracy });

test("shot marking: knows when the player stands on a tee", () => {
  assert.equal(atTee(hole, fix(offset(tee, 90, 10))), true);
  assert.equal(atTee(hole, fix(offset(tee, 90, 60))), false);
  assert.equal(atTee(hole, fix(offset(tee, 90, 10), 50)), false); // poor GPS
  assert.equal(atTee(hole, null), false);
});

test("shot marking: distance only when both ends are known and sensible", () => {
  const ball = offset(tee, 0, 200);
  assert.equal(Math.round(shotMetres(tee, fix(ball))!), 200);
  assert.equal(shotMetres(null, fix(ball)), null);
  assert.equal(shotMetres(tee, fix(ball, 45)), null);
  assert.equal(shotMetres(tee, fix(offset(tee, 0, 2))), null); // double tap
  assert.equal(shotMetres(tee, fix(offset(tee, 0, 500))), null); // lost signal
});

test("shot marking: club distances are the middle shot, in yards, from shots with a club", () => {
  assert.equal(median([1, 9, 3]), 3);
  assert.equal(median([]), null);
  const y = (yd: number) => yd * 0.9144;
  const s = clubStats([
    { club: "7 iron", metres: y(150) },
    { club: "7 iron", metres: y(90) }, // topped
    { club: "7 iron", metres: y(155) },
    { club: "Driver", metres: y(240) },
    { club: null, metres: y(200) },
    { club: "Bazooka", metres: y(300) },
  ]);
  assert.deepEqual(s, [
    { club: "Driver", yards: 240, shots: 1 },
    { club: "7 iron", yards: 150, shots: 3 },
  ]);
});
