import { test } from "node:test";
import assert from "node:assert/strict";
import { cardComplete, confirmerFor, groupReady, resolveHole, nextInRound, playOrder, puttsFor, running, startChoices, toParText, trend, type PlaySetup } from "../src/lib/play";
import { cardTotals } from "../src/lib/card-score";

const setup = (o: Partial<PlaySetup>): PlaySetup => ({ tee: "t", holes: 18, nine: 1, start: 1, players: [], ...o });
const all = (from: number, to: number, v = 4) => Object.fromEntries(Array.from({ length: to - from + 1 }, (_, i) => [from + i, v]));

test("play order goes round the course from the starting hole", () => {
  assert.deepEqual(playOrder(setup({ start: 1 })).slice(0, 3), [1, 2, 3]);
  const from3 = playOrder(setup({ start: 3 }));
  assert.equal(from3.length, 18);
  assert.deepEqual(from3.slice(-3), [18, 1, 2]);
  assert.deepEqual(playOrder(setup({ holes: 9, nine: 10, start: 12 })), [12, 13, 14, 15, 16, 17, 18, 10, 11]);
  assert.deepEqual(playOrder(setup({ holes: 9, nine: 1, start: 3 })), [3, 4, 5, 6, 7, 8, 9, 1, 2]);
});

test("next hole in the round, none after the last", () => {
  const s = setup({ start: 3 });
  assert.equal(nextInRound(s, 18), 1);
  assert.equal(nextInRound(s, 2), null);
  assert.equal(nextInRound(setup({ holes: 9, nine: 1, start: 1 }), 9), null);
});

test("starting holes come from the club's starting tees", () => {
  assert.deepEqual(startChoices(["1", "3"], 18, 1), [1, 3]);
  assert.deepEqual(startChoices(["1", "3"], 9, 1), [1, 3]);
  assert.deepEqual(startChoices(["1", "3"], 9, 10), [10, 12]);
  assert.deepEqual(startChoices(["1", "10"], 9, 10), [10]);
  assert.deepEqual(startChoices([], 18, 1), [1]);
});

test("running score and to-par", () => {
  const par = Array(18).fill(4);
  assert.deepEqual(running({ scores: { 1: 5, 2: 3, 3: 4 } }, par), { thru: 3, strokes: 12, toPar: 0 });
  assert.equal(toParText(0), "E");
  assert.equal(toParText(3), "+3");
  assert.equal(toParText(-1), "-1");
});

test("a card is complete when every hole of the round is in", () => {
  const s = setup({ holes: 9, nine: 10, start: 12 });
  assert.equal(cardComplete({ date: "d", scores: all(10, 17), setup: s }), null);
  assert.deepEqual(cardComplete({ date: "d", scores: all(10, 18), setup: s }), { holes: 9, start: 10 });
  assert.deepEqual(cardComplete({ date: "d", scores: all(1, 18), setup: setup({ start: 3 }) }), { holes: 18, start: 1 });
  // Older cards without a setup
  assert.deepEqual(cardComplete({ date: "d", scores: all(1, 9) }), { holes: 9, start: 1 });
});

test("putts go with the round only when every hole has them", () => {
  const card = { date: "d", scores: all(1, 9), putts: all(1, 9, 2) };
  assert.deepEqual(puttsFor(card, 9, 1), Array(9).fill(2));
  assert.equal(puttsFor({ ...card, putts: all(1, 8, 2) }, 9, 1), null);
  assert.deepEqual(puttsFor({ date: "d", scores: {}, putts: { 10: 0, 11: 1, 12: 2, 13: 2, 14: 2, 15: 2, 16: 2, 17: 2, 18: 3 } }, 9, 10), [0, 1, 2, 2, 2, 2, 2, 2, 3]);
});

test("handicap trend compares with about five rounds ago", () => {
  assert.equal(trend([null, null]), null);
  assert.equal(trend([null, 20, 19.5]), "down");
  assert.equal(trend([18, 18.4]), "up");
  assert.equal(trend([18, 18]), "same");
});

test("group card: same number agrees, different numbers are flagged", () => {
  assert.deepEqual(resolveHole([]), { state: "empty" });
  assert.deepEqual(resolveHole([{ by: "a", strokes: 5, putts: 2, at: "1" }, { by: "b", strokes: 5, putts: 1, at: "2" }]), { state: "ok", strokes: 5, putts: 1 });
  const f = resolveHole([{ by: "a", strokes: 6, putts: 2, at: "1" }, { by: "b", strokes: 5, putts: null, at: "2" }]);
  assert.equal(f.state, "flagged");
  assert.deepEqual(f.state === "flagged" && f.options.map((o) => o.strokes), [5, 6]);
});

test("a par someone left untouched gives way to a real entry, without a flag", () => {
  const assumed = { by: "a", strokes: 4, putts: 2, at: "1", assumed: true };
  assert.deepEqual(resolveHole([assumed]), { state: "ok", strokes: 4, putts: 2 });
  assert.deepEqual(resolveHole([assumed, { by: "b", strokes: 6, putts: 2, at: "2" }]), { state: "ok", strokes: 6, putts: 2 });
  // Two real entries that differ are still flagged.
  const f = resolveHole([assumed, { by: "b", strokes: 6, putts: 2, at: "2" }, { by: "c", strokes: 5, putts: 2, at: "3" }]);
  assert.equal(f.state, "flagged");
});

test("group card finishes only when every hole is in and agreed", () => {
  const ok = { state: "ok", strokes: 4, putts: 2 } as const;
  const order = [1, 2];
  assert.deepEqual(groupReady(order, [{ holes: { 1: ok, 2: ok } }]), { ready: true, flagged: 0, missing: 0, gaps: [] });
  // A guest with no score on a hole doesn't hold up the finish; a member does, and the gap says where.
  const guestGap = groupReady(order, [{ memberId: "m1", holes: { 1: ok, 2: ok } }, { memberId: null, holes: { 1: ok } }]);
  assert.equal(guestGap.ready, true);
  const memberGap = groupReady(order, [{ id: "p1", name: "Ravi", memberId: "m1", holes: { 1: ok } }]);
  assert.deepEqual(memberGap.gaps, [{ hole: 2, playerId: "p1", name: "Ravi", kind: "missing" }]);
  assert.equal(groupReady(order, [{ holes: { 1: ok } }]).missing, 1);
  assert.equal(groupReady(order, [{ holes: { 1: ok, 2: { state: "flagged", options: [] } } }]).ready, false);
});

test("who confirms a round from a group card", () => {
  assert.equal(confirmerFor("a", ["a", "b", "c"], "c"), "c");
  assert.equal(confirmerFor("a", ["a", "b"], "a"), "b");
  assert.equal(confirmerFor("a", ["a"], "a"), null); // only guests with him: the secretary approves
});

test("card totals: gross, net and Stableford points from the course handicap", () => {
  const par = Array(18).fill(4);
  const si = Array.from({ length: 18 }, (_, i) => i + 1);
  // Two holes: a 5 on stroke index 1 and a 4 on stroke index 2, with a handicap of 1 (a stroke on SI 1 only).
  const t = cardTotals({ 1: 5, 2: 4 }, par, si, 1);
  assert.deepEqual(t, { thru: 2, gross: 9, grossToPar: 1, net: 8, netToPar: 0, points: 4, nines: null });
  // Both nines in: Out and In for gross, net and points.
  const both = cardTotals({ 1: 5, 10: 6 }, par, si, 1);
  assert.equal(both.nines![0].gross, 5);
  assert.equal(both.nines![1].gross, 6);
  assert.equal(both.nines![0].gross + both.nines![1].gross, both.gross);
  assert.equal(both.nines![0].points! + both.nines![1].points!, both.points);
  // No handicap (a guest): gross only.
  const g = cardTotals({ 1: 5 }, par, si, null);
  assert.equal(g.gross, 5);
  assert.equal(g.net, null);
  assert.equal(g.points, null);
});
