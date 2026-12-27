import { test } from "node:test";
import assert from "node:assert/strict";
import { asksAtTurn, atTurn, closedRound, lastScored, startsStraight, carryOn, cardComplete, confirmerFor, groupReady, holeInPlay, holesFor, roundFor, resolveHole, nextInRound, playOrder, puttsFor, running, scoreTarget, startChoices, toParText, trend, type PlaySetup } from "../src/lib/play";
import { cardTotals } from "../src/lib/card-score";

const setup = (o: Partial<PlaySetup>): PlaySetup => ({ tee: "t", holes: 18, nine: 1, start: 1, players: [], ...o });
const all = (from: number, to: number, v = 4) => Object.fromEntries(Array.from({ length: to - from + 1 }, (_, i) => [from + i, v]));

test("play order goes round the course from the starting hole", () => {
  assert.deepEqual(playOrder(setup({ start: 1 })).slice(0, 3), [1, 2, 3]);
  const from3 = playOrder(setup({ start: 3 }));
  assert.equal(from3.length, 18);
  assert.deepEqual(from3.slice(0, 9), [3, 4, 5, 6, 7, 8, 9, 1, 2]); // the front nine round first
  assert.deepEqual(from3.slice(9), [10, 11, 12, 13, 14, 15, 16, 17, 18]);
  assert.deepEqual(playOrder(setup({ start: 12 })).slice(0, 10), [12, 13, 14, 15, 16, 17, 18, 10, 11, 1]);
  assert.deepEqual(playOrder(setup({ holes: 9, nine: 10, start: 12 })), [12, 13, 14, 15, 16, 17, 18, 10, 11]);
  assert.deepEqual(playOrder(setup({ holes: 9, nine: 1, start: 3 })), [3, 4, 5, 6, 7, 8, 9, 1, 2]);
});

test("next hole in the round, none after the last", () => {
  const s = setup({ start: 3 });
  assert.equal(nextInRound(s, 2), 10);
  assert.equal(nextInRound(s, 18), null);
  assert.equal(nextInRound(setup({ holes: 9, nine: 1, start: 1 }), 9), null);
});

test("starting holes come from the club's starting tees", () => {
  assert.deepEqual(startChoices(18, 1), Array.from({ length: 18 }, (_, i) => i + 1));
  assert.deepEqual(startChoices(9, 1), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.deepEqual(startChoices(9, 10), [10, 11, 12, 13, 14, 15, 16, 17, 18]);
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

const ok = (strokes = 4) => ({ state: "ok" as const, strokes, putts: null });
const holesOf = (list: number[]) => Object.fromEntries(list.map((h) => [h, ok()]));

test("a player who joins part way round only has holes from where they joined", () => {
  const order = playOrder(setup({ start: 3 }));
  assert.deepEqual(holesFor(order, null), order);
  assert.deepEqual(holesFor(order, 3), order);
  assert.deepEqual(holesFor(order, 17), [17, 18]);
  assert.deepEqual(holesFor(order.slice(0, 9), 14), []); // joined after the round ended at nine
  const early = { holes: holesOf(order) };
  const late = { holes: holesOf([17, 18]), fromHole: 17 };
  assert.equal(groupReady(order, [early, late]).ready, true);
  assert.equal(groupReady(order, [early, { ...late, fromHole: 16 }]).missing, 1);
  // Carry on goes to the next hole someone still needs, not back to the late joiner's first holes.
  const mid = { memberId: "a", holes: holesOf(order.slice(0, 17)) }; // through hole 17
  assert.equal(carryOn({ order, players: [mid, { memberId: "b", holes: holesOf([17]), fromHole: 17 }] }, "a", null).next, 18);
});

test("only all 18 or a full front or back nine makes a handicap round", () => {
  const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
  assert.deepEqual(roundFor(range(1, 18)), { holes: 18, start: 1 });
  assert.deepEqual(roundFor(range(1, 9)), { holes: 9, start: 1 });
  assert.deepEqual(roundFor(range(5, 18)), { holes: 9, start: 10 }); // joined on 5: back nine counts
  assert.equal(roundFor(range(3, 11)), null); // started on 3, stopped after nine
  assert.equal(roundFor([15, 16, 17, 18, 1, 2]), null);
});

test("the turn: an 18-hole card with nine holes in asks once", () => {
  const order = playOrder(setup({ start: 1 }));
  const card = (o: Partial<Parameters<typeof atTurn>[0]> = {}) => ({
    holes: 18,
    order,
    endedAfter: null,
    turnAnswered: false,
    players: [{ holes: holesOf(range9) }, { holes: holesOf([5, 6, 7, 8, 9]), fromHole: 5 }],
    ...o,
  });
  const range9 = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  assert.equal(atTurn(card()), true);
  assert.equal(atTurn(card({ turnAnswered: true })), false);
  assert.equal(atTurn(card({ endedAfter: 9, order: order.slice(0, 9) })), false);
  assert.equal(atTurn(card({ holes: 9, order: order.slice(0, 9) })), false);
  assert.equal(atTurn(card({ players: [{ holes: holesOf(range9.slice(0, 8)) }] })), false);
  assert.equal(atTurn(card({ players: [{ holes: holesOf(range9) }, { holes: {}, fromHole: 12 }] })), true);
});

test("the hole being played is the one after the last score entered", () => {
  const ok = { state: "ok" as const, strokes: 4, putts: null };
  const card = (holes: Record<number, typeof ok>, order = [3, 4, 5, 6], status = "playing") => ({
    status,
    order,
    players: [
      { memberId: "me", fromHole: null, holes: {} },
      { memberId: "b", fromHole: null, holes },
    ],
  });
  // Nothing scored: the start hole (a shotgun start on 3 included).
  assert.equal(holeInPlay(card({}), "me"), 3);
  // A partner entered hole 3 and 4: on to 5.
  assert.equal(holeInPlay(card({ 3: ok, 4: ok }), "me"), 5);
  // A hole skipped: still the one after the last scored.
  assert.equal(holeInPlay(card({ 3: ok, 5: ok }), "me"), 6);
  // All done, finished, or no round: none.
  assert.equal(holeInPlay(card({ 3: ok, 4: ok, 5: ok, 6: ok }), "me"), null);
  assert.equal(holeInPlay(card({}, [3, 4], "finished"), "me"), null);
  assert.equal(holeInPlay(null, "me"), null);
});

test("any starting hole: straight on by number for competitions and other starts; 1 and 3 stay as before", () => {
  const tees = ["1", "3"];
  assert.equal(startsStraight(1, tees, false), false);
  assert.equal(startsStraight(3, tees, false), false);
  assert.equal(startsStraight(10, tees, false), false);
  assert.equal(startsStraight(7, tees, false), true);
  assert.equal(startsStraight(3, tees, true), true);
  const at = (start: number, straight: boolean) => playOrder({ holes: 18, nine: 1, start, straight });
  assert.deepEqual(at(7, true), [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 1, 2, 3, 4, 5, 6]);
  assert.deepEqual(at(18, true), [18, ...Array.from({ length: 17 }, (_, i) => i + 1)]);
  assert.deepEqual(at(3, true).slice(0, 3), [3, 4, 5]);
  assert.deepEqual(at(3, true).slice(-2), [1, 2]);
  assert.deepEqual(at(3, false).slice(0, 10), [3, 4, 5, 6, 7, 8, 9, 1, 2, 10]); // unchanged
  assert.deepEqual(at(1, true), at(1, false));
  for (let h = 1; h <= 18; h++) assert.deepEqual([...at(h, true)].sort((a, b) => a - b), Array.from({ length: 18 }, (_, i) => i + 1));
});

test("no 'finish with 9?' in competitions or after a nine that isn't the front or back", () => {
  const order = (start: number, straight: boolean) => playOrder({ holes: 18, nine: 1, start, straight });
  assert.equal(asksAtTurn({ holes: 18, order: order(1, false) }), true);
  assert.equal(asksAtTurn({ holes: 18, order: order(3, false) }), true);
  assert.equal(asksAtTurn({ holes: 18, order: order(10, true) }), true);
  assert.equal(asksAtTurn({ holes: 18, order: order(1, true), competition: true }), false);
  assert.equal(asksAtTurn({ holes: 18, order: order(7, true) }), false);
  assert.equal(asksAtTurn({ holes: 9, order: order(1, false).slice(0, 9) }), false);
});

test("exit part way: holes up to the last one scored stay; a full nine still makes a round", () => {
  const order = playOrder({ holes: 18, nine: 1, start: 1 });
  assert.deepEqual(holesFor(order, null, 9), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.deepEqual(holesFor(order, 4, 6), [4, 5, 6]);
  const ok = (hs: number[]) => Object.fromEntries(hs.map((h) => [h, { state: "ok" as const, strokes: 4, putts: null }]));
  assert.equal(lastScored(order, ok([1, 2, 3])), 3);
  assert.equal(lastScored(order, {}), null);
  assert.deepEqual(closedRound(order, { toHole: 9, holes: ok([1, 2, 3, 4, 5, 6, 7, 8, 9]) }).kind, { holes: 9, start: 1 });
  assert.equal(closedRound(order, { toHole: 7, holes: ok([1, 2, 3, 4, 5, 6, 7]) }).kind, null);
  assert.deepEqual(closedRound(order, { holes: ok(order) }).kind, { holes: 18, start: 1 });
  // A player who left after hole 9 doesn't hold up the finish of the back nine.
  const players = [
    { memberId: "a", toHole: 9, holes: ok([1, 2, 3, 4, 5, 6, 7, 8, 9]) },
    { memberId: "b", holes: ok(order) },
  ];
  assert.equal(groupReady(order, players).ready, true);
});

test("Add score is for the hole on screen, or the one just played when it has no score yet", () => {
  const order = playOrder(setup({ start: 3 }));
  const scored = (...holes: number[]) => (h: number) => holes.includes(h);
  // Standing on the first hole of the round: that hole.
  assert.equal(scoreTarget(order, 3, scored()), 3);
  // The screen moved on to the 4th by GPS before the 3rd was scored: the 3rd first.
  assert.equal(scoreTarget(order, 4, scored()), 3);
  // The 3rd is in: the 4th.
  assert.equal(scoreTarget(order, 4, scored(3)), 4);
  // Looking back at a hole already scored: change that hole.
  assert.equal(scoreTarget(order, 4, scored(3, 4)), 4);
  // Never further back than one hole: a player who keeps no score for a while is not walked back through them.
  assert.equal(scoreTarget(order, 7, scored(3)), 6);
  // Across the turn of a round started on the 3rd (9, then 1): the one before in the order played.
  assert.equal(scoreTarget(order, 1, scored(3, 4, 5, 6, 7, 8)), 9);
  // A hole that is not on the card (looking around): itself.
  assert.equal(scoreTarget([1, 2, 3], 12, scored()), 12);
});
