import { test } from "node:test";
import assert from "node:assert/strict";
import {
  adjustedGross,
  courseHandicap,
  differential,
  forPlayer,
  formatIndex,
  handicapIndex,
  holeIndexes,
  parseHoles,
  scoreHistory,
  nineHoleDifferential,
  stats,
  strokesOnHole,
  type TeeSet,
} from "../src/lib/handicap";

const tee: TeeSet = {
  id: "t1",
  name: "White",
  rating: 70.0,
  slope: 113,
  par: [4, 4, 3, 5, 4, 4, 3, 5, 4, 4, 4, 3, 5, 4, 4, 3, 5, 4], // 72
  stroke_index: [1, 3, 5, 7, 9, 11, 13, 15, 17, 2, 4, 6, 8, 10, 12, 14, 16, 18],
};
const tees = new Map([[tee.id, tee]]);

test("holes covered by 9 and 18 hole rounds", () => {
  assert.deepEqual(holeIndexes({ holes: 9, start_hole: 1 }), [0, 1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(holeIndexes({ holes: 9, start_hole: 10 })[0], 9);
  assert.equal(holeIndexes({ holes: 18, start_hole: 1 }).length, 18);
});

test("course handicap uses slope and rating minus par", () => {
  assert.equal(courseHandicap(10, tee), 8); // 10 + (70 - 72)
  assert.equal(courseHandicap(10, { ...tee, slope: 130 }), 10); // 11.5 - 2 = 9.5 -> 10
});

test("strokes per hole, including plus handicaps", () => {
  assert.equal(strokesOnHole(20, 1), 2);
  assert.equal(strokesOnHole(20, 3), 1);
  assert.equal(strokesOnHole(5, 5), 1);
  assert.equal(strokesOnHole(5, 6), 0);
  assert.equal(strokesOnHole(-2, 18), -1);
  assert.equal(strokesOnHole(-2, 16), 0);
});

test("adjusted gross caps holes at net double bogey, or par + 5 with no index", () => {
  const scores = [12, ...Array(17).fill(4)];
  const r = { holes: 18, start_hole: 1, scores };
  // No index: hole 1 capped at 4 + 5 = 9
  assert.equal(adjustedGross(r, tee, null), 9 + 17 * 4);
  // Index 0 -> course hcp -2 -> hole 1 (SI 1) gets no stroke back: cap 6
  assert.equal(adjustedGross(r, tee, 0), 6 + 17 * 4);
});

test("differential and handicap index table", () => {
  assert.equal(differential(85, tee), 15);
  assert.equal(differential(85, { ...tee, slope: 130 }), 13);
  assert.equal(handicapIndex([20, 18]), null);
  assert.equal(handicapIndex([20, 18, 16]), 14); // lowest 1, minus 2
  assert.equal(handicapIndex(Array(20).fill(10)), 10);
  const twenty = Array.from({ length: 20 }, (_, i) => i + 1); // best 8 = 1..8, avg 4.5
  assert.equal(handicapIndex(twenty), 4.5);
  assert.equal(handicapIndex([90, 90, 90]), 54);
});

test("score history counts 9 and 18 hole rounds towards the index", () => {
  const mk = (id: string, day: string, holes: number, per: number) => ({
    id, played_on: day, holes, start_hole: 1, tee_set_id: "t1", scores: Array(holes).fill(per),
  });
  const { rounds, index } = scoreHistory(
    [mk("a", "2026-12-03", 18, 5), mk("b", "2026-12-01", 18, 5), mk("c", "2026-12-02", 9, 6), mk("d", "2026-12-04", 18, 5)],
    tees,
  );
  assert.deepEqual(rounds.map((r) => r.id), ["b", "c", "a", "d"]);
  assert.equal(rounds[1].differential, null); // no index yet: a nine waits for a second nine
  assert.equal(rounds[0].toPar, 18);
  assert.equal(index, 18); // three 18-hole differentials (54 holes): lowest 20, minus 2
  const st = stats(rounds, tees);
  assert.equal(st.rounds, 4);
  assert.equal(st.average18, 90);
  assert.equal(st.perHole[0].played, 4);
  assert.equal(st.perHole[17].played, 3);
});

test("parse hole lists and format index", () => {
  assert.equal(parseHoles("4 4 3"), null);
  assert.deepEqual(parseHoles(tee.par.join(", ")), tee.par);
  assert.equal(formatIndex(null), "–");
  assert.equal(formatIndex(-1.2), "+1.2");
  assert.equal(formatIndex(12), "12.0");
});

test("a 9-hole round adds the expected nine from the index", () => {
  const nine = nineHoleDifferential(40, tee, 10); // 40 - 35 = 5, plus 10 * 0.52 + 1.2 = 6.4
  assert.equal(nine, 11.4);
  assert.equal(nineHoleDifferential(40, tee, null), 10);
});

const mk = (id: string, day: string, holes: number, scores: number[] | number) => ({
  id, played_on: day, holes, start_hole: 1, tee_set_id: "t1", scores: Array.isArray(scores) ? scores : Array(holes).fill(scores),
});
const day = (n: number) => new Date(Date.UTC(2025, 0, 1) + n * 864e5).toISOString().slice(0, 10);

test("54 holes for a first index: two nines make one 18-hole differential", () => {
  const nines = Array.from({ length: 5 }, (_, i) => mk(`n${i}`, day(i), 9, 5)); // 45 on 35 -> 10 each
  const five = scoreHistory(nines, tees);
  assert.deepEqual(five.rounds.map((r) => r.differential), [null, 20, null, 20, null]);
  assert.equal(five.index, null); // 45 holes: no index yet
  const six = scoreHistory([...nines, mk("n5", day(5), 9, 5)], tees);
  assert.equal(six.index, 18); // 54 holes: three differentials of 20, lowest minus 2
  // With an index, a nine uses the expected nine at once.
  const seven = scoreHistory([...nines, mk("n5", day(5), 9, 5), mk("n6", day(6), 9, 5)], tees);
  assert.equal(seven.rounds[6].differential, round1(10 + 18 * 0.52 + 1.2));
});
const round1 = (n: number) => Math.round(n * 10) / 10;

test("exceptional score reduction takes 1 or 2 off the last 20 differentials", () => {
  const base = Array.from({ length: 5 }, (_, i) => mk(`b${i}`, day(i), 18, 5)); // differential 20 each -> index 20
  const before = scoreHistory(base, tees).index; // 5 rounds: lowest 1, no adjustment
  assert.equal(before, 20);
  // 82 -> differential 10, ten below 20: cut of 2 for everything, so the lowest becomes 8.
  const great = [...Array(10).fill(4), ...Array(8).fill(4)];
  great[0] = 14; great[1] = 6; // 82 gross, but hole 1 capped at net double bogey
  const r = scoreHistory([...base, mk("x", day(6), 18, great)], tees);
  const d = r.rounds[5].differential!;
  assert.ok(20 - d >= 10, `differential ${d}`);
  assert.equal(d, 7); // hole 1 capped at 7 (net double bogey with one stroke): 77 on 70
  assert.equal(r.index, 10.5); // all six cut by 2 (18 x5, 5): 6 rounds -> lowest 2 averaged (11.5), minus 1
});

test("soft and hard caps hold back a fast rise after 20 rounds", () => {
  const good = Array.from({ length: 20 }, (_, i) => mk(`g${i}`, day(i), 18, 4)); // 72 on 70: differential 2
  const g = scoreHistory(good, tees);
  assert.equal(g.index, 2);
  const bad = Array.from({ length: 20 }, (_, i) => mk(`w${i}`, day(30 + i), 18, 6)); // differential 38
  const r = scoreHistory([...good, ...bad], tees);
  assert.equal(r.low, 0); // the lowest index in the past year came after the first 3 rounds (2 - 2)
  assert.equal(r.index, 5); // differentials of 38 would give 38: hard cap at low + 5
});

test("lady members play off the ladies' rating and slope where the tees have them", () => {
  const blue: TeeSet = { ...tee, id: "b", rating: 71.9, slope: 128, ladies_rating: 78.2, ladies_slope: 136 };
  assert.equal(forPlayer(blue, false).rating, 71.9);
  assert.equal(forPlayer(blue, true).rating, 78.2);
  assert.equal(forPlayer(blue, true).slope, 136);
  assert.equal(forPlayer(tee, true), tee); // no ladies' figures: unchanged
  // Index 18.0: men 18*128/113 + (71.9-72) = 20.29 -> 20; ladies 18*136/113 + (78.2-72) = 27.86 -> 28.
  assert.equal(courseHandicap(18, forPlayer(blue, false)), 20);
  assert.equal(courseHandicap(18, forPlayer(blue, true)), 28);
  // The same 90 is a lower differential for a lady: (113/136)*(90-78.2) = 9.8 vs (113/128)*(90-71.9) = 16.0.
  const r = { id: "r", played_on: "2026-12-10", holes: 18, start_hole: 1, scores: Array(18).fill(5), tee_set_id: "b" };
  const m = new Map([["b", blue]]);
  assert.ok(scoreHistory([{ ...r, member_lady: true }], m).rounds[0].differential! < scoreHistory([r], m).rounds[0].differential!);
});
