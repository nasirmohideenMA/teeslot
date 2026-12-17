import { test } from "node:test";
import assert from "node:assert/strict";
import {
  advance,
  awardPrizes,
  betterBall,
  blockSpan,
  buildBracket,
  countback,
  defaultAllowance,
  divisionOf,
  groupSizes,
  holeOrder,
  makeGroups,
  makeTeams,
  matchStrokes,
  parseDivisions,
  playingHandicap,
  rank,
  roundName,
  scoreCard,
  scrambleHandicap,
  seedOrder,
  stablefordPoints,
  teeTimes,
  type Card,
} from "../src/lib/tournament";

const tee = {
  par: [4, 4, 3, 5, 4, 4, 3, 5, 4, 4, 4, 3, 5, 4, 4, 3, 5, 4], // 72
  stroke_index: [1, 3, 5, 7, 9, 11, 13, 15, 17, 2, 4, 6, 8, 10, 12, 14, 16, 18],
};
const parCard = (): Card => [...tee.par];

test("standard allowances by format", () => {
  assert.equal(defaultAllowance("individual").pct, 95);
  assert.equal(defaultAllowance("fourball").pct, 85);
  assert.equal(defaultAllowance("matchplay").pct, 100);
  assert.deepEqual(defaultAllowance("scramble", 4).team, [25, 20, 15, 10]);
  assert.deepEqual(defaultAllowance("scramble", 2).team, [35, 15]);
});

test("playing handicap rounds the allowance", () => {
  assert.equal(playingHandicap(20, 95), 19);
  assert.equal(playingHandicap(18, 95), 17); // 17.1
  assert.equal(playingHandicap(10, 85), 9); // 8.5 rounds up
  assert.equal(playingHandicap(0, 95), 0);
});

test("scramble team handicap weights low to high", () => {
  // 4 players 8, 24, 12, 16 -> 8*25% + 12*20% + 16*15% + 24*10% = 2 + 2.4 + 2.4 + 2.4 = 9.2
  assert.equal(scrambleHandicap([8, 24, 12, 16], [25, 20, 15, 10]), 9);
  // 2 players 10 and 20 -> 3.5 + 3 = 6.5 -> 7
  assert.equal(scrambleHandicap([20, 10], [35, 15]), 7);
});

test("match play strokes are the difference", () => {
  assert.deepEqual(matchStrokes(5, 17), { a: 0, b: 12 });
  assert.deepEqual(matchStrokes(20, 8, 100), { a: 12, b: 0 });
  assert.deepEqual(matchStrokes(10, 10), { a: 0, b: 0 });
});

test("Stableford points", () => {
  assert.equal(stablefordPoints(4, 4, 0), 2); // par
  assert.equal(stablefordPoints(3, 4, 0), 3); // birdie
  assert.equal(stablefordPoints(5, 4, 1), 2); // net par
  assert.equal(stablefordPoints(8, 4, 1), 0); // never below zero
  assert.equal(stablefordPoints(2, 4, 0), 4); // eagle
});

test("net scores and points on a full card", () => {
  const card = parCard().map((p) => (p ?? 0) + 1); // bogey every hole: 90
  const r = scoreCard(card, tee, 18);
  assert.equal(r.thru, 18);
  assert.equal(r.gross, 90);
  assert.equal(r.grossToPar, 18);
  assert.equal(r.net, 72);
  assert.equal(r.netToPar, 0);
  assert.equal(r.points, 36);
  assert.equal(r.grossPoints, 18);
  // Strokes go to the hardest holes: 10 strokes -> SI 1..10 get one each.
  const ten = scoreCard(card, tee, 10);
  assert.equal(ten.net, 80);
  assert.equal(ten.perHole.net[0], 4); // hole 1 is SI 1
  assert.equal(ten.perHole.net[8], 5); // hole 9 is SI 17
});

test("partly played card counts holes so far", () => {
  const card: Card = Array(18).fill(null);
  card[0] = 5;
  card[1] = 4;
  const r = scoreCard(card, tee, 0);
  assert.equal(r.thru, 2);
  assert.equal(r.grossToPar, 1);
});

test("better-ball takes the best of the pair each hole", () => {
  const a = parCard();
  const b = parCard();
  a[0] = 6;
  b[0] = 3;
  b[1] = 7;
  const r = betterBall([scoreCard(a, tee, 0), scoreCard(b, tee, 0)], tee);
  assert.equal(r.perHole.gross[0], 3);
  assert.equal(r.perHole.gross[1], 4);
  assert.equal(r.gross, 71);
  assert.equal(r.points, 37);
});

test("countback: last 9, then 6, 3, last hole", () => {
  const a = parCard();
  const b = parCard();
  a[0] = 3; // a better on the front
  a[17] = 5;
  b[1] = 5; // b worse on the front
  b[2] = 2;
  // Same total; a is worse over the last 9 (one over), b is level on the back.
  assert.ok(countback(a, b, true) > 0);
  const c = parCard();
  const d = parCard();
  c[9] = 5; // c bogey on 10
  c[10] = 3; // birdie on 11
  d[16] = 6; // d bogey on 17
  d[15] = 2; // birdie on 16
  // last 9 equal, last 6 equal (13-18: d +1-1 = 0... c 0) -> last 3: d (16-18) = 2+6+4=12 vs c 12 -> equal; last hole equal
  // then 17: c 5 vs d 6 -> c better
  assert.ok(countback(c, d, true) < 0);
  // Stableford: higher is better.
  assert.ok(countback([...Array(17).fill(2), 3], Array(18).fill(2), false) < 0);
});

test("rank splits full-card ties by countback and shares live ties", () => {
  const players = [
    { id: "a", card: parCard() },
    { id: "b", card: parCard() },
    { id: "c", card: Array(18).fill(null) as Card },
  ];
  players[0].card[0] = 5;
  players[0].card[17] = 3; // a: birdie on 18
  players[1].card[17] = 5;
  players[1].card[0] = 3; // b: bogey on 18
  const res = new Map(players.map((p) => [p.id, scoreCard(p.card, tee, 0)]));
  const r = rank(players, (p) => res.get(p.id)!, "gross");
  assert.deepEqual(r.map((x) => [x.item.id, x.pos, x.tied]), [["a", 1, false], ["b", 2, false], ["c", 3, false]]);

  const live = [
    { id: "x", card: [4, 4, ...Array(16).fill(null)] as Card },
    { id: "y", card: [4, ...Array(17).fill(null)] as Card },
  ];
  const lr = rank(live, (p) => scoreCard(p.card, tee, 0), "gross");
  assert.deepEqual(lr.map((x) => [x.item.id, x.pos, x.tied]), [["x", 1, true], ["y", 1, true]]);
});

test("Stableford ranks highest first", () => {
  const good = parCard();
  good[3] = 4; // birdie
  const r = rank([{ c: parCard() }, { c: good }], (p) => scoreCard(p.c, tee, 0), "points");
  assert.equal(scoreCard(r[0].item.c, tee, 0).points, 37);
});

test("divisions from text and bands", () => {
  const d = parseDivisions("B 13-24, A 0-12")!;
  assert.deepEqual(d.map((x) => x.name), ["A", "B"]);
  assert.equal(divisionOf(5, d), "A");
  assert.equal(divisionOf(13, d), "B");
  assert.equal(divisionOf(30, d), "B"); // above every band -> top band
  assert.equal(divisionOf(-2, d), "A"); // plus handicap -> first band
  assert.equal(parseDivisions("nonsense"), null);
  assert.deepEqual(parseDivisions(""), []);
  assert.equal(divisionOf(10, []), null);
});

test("draw groups balanced sizes by handicap", () => {
  assert.deepEqual(groupSizes(10, 4), [4, 3, 3]);
  assert.deepEqual(groupSizes(8, 4), [4, 4]);
  assert.deepEqual(groupSizes(5, 4), [3, 2]);
  assert.deepEqual(groupSizes(0, 4), []);
  const players = [20, 3, 15, 8, 30, 1, 12].map((h) => ({ h }));
  const g = makeGroups(players, (p) => p.h, 4);
  assert.deepEqual(g.map((x) => x.map((p) => p.h)), [[1, 3, 8, 12], [15, 20, 30]]);
});

test("teams are dealt in a snake", () => {
  const t = makeTeams([1, 2, 3, 4, 5, 6, 7, 8].map((h) => ({ h })), (p) => p.h, 2);
  assert.deepEqual(t.map((x) => x.map((p) => p.h)), [[1, 8], [2, 7], [3, 6], [4, 5]]);
});

test("tee times and shotgun starts", () => {
  assert.deepEqual(teeTimes(3, "07:00", 10, false, 1), [
    { time: "07:00", startHole: 1 },
    { time: "07:10", startHole: 1 },
    { time: "07:20", startHole: 1 },
  ]);
  const s = teeTimes(3, "08:00", 10, true);
  assert.deepEqual(s.map((x) => x.time), ["08:00", "08:00", "08:00"]);
  assert.deepEqual(s.map((x) => x.startHole), [1, 2, 3]);
  assert.deepEqual(blockSpan(["07:00", "07:10", "07:20"], 10, false), { start: "07:00", end: "07:30" });
  assert.deepEqual(blockSpan(["08:00"], 10, true), { start: "08:00", end: "13:00" });
  assert.deepEqual(holeOrder(16).slice(0, 4), [16, 17, 18, 1]);
});

test("bracket seeding and byes", () => {
  assert.deepEqual(seedOrder(8), [1, 8, 4, 5, 2, 7, 3, 6]);
  const m = buildBracket(["s1", "s2", "s3", "s4", "s5", "s6"]);
  assert.equal(m.filter((x) => x.round === 1).length, 4);
  assert.equal(m.filter((x) => x.round === 3).length, 1);
  // Seeds 1 and 2 get byes and are already in round 2.
  const r1 = m.filter((x) => x.round === 1);
  assert.deepEqual([r1[0].a, r1[0].b, r1[0].winner], ["s1", null, "s1"]);
  const r2 = m.filter((x) => x.round === 2);
  assert.equal(r2[0].a, "s1");
  assert.equal(r2[1].a, "s2");
});

test("bracket advancing to the final", () => {
  let m = buildBracket(["a", "b", "c", "d"]);
  // round 1: a v d (slot 0), b v c (slot 1)
  m = advance(m, 1, 0, "d", "2&1");
  m = advance(m, 1, 1, "b", "19th");
  const final = m.find((x) => x.round === 2)!;
  assert.deepEqual([final.a, final.b], ["d", "b"]);
  m = advance(m, 2, 0, "b", "1 up");
  assert.equal(m.find((x) => x.round === 2)!.winner, "b");
  assert.throws(() => advance(m, 1, 0, "a", "3&2"), /next round/);
  assert.throws(() => advance(m, 1, 1, "zzz", "1 up"), /one of the two/);
  assert.equal(roundName(2, 2), "Final");
  assert.equal(roundName(1, 2), "Semi-finals");
});

test("prizes: one main prize each, gross first", () => {
  const prizes = [
    { id: "g1", kind: "gross" as const, division: null, place: 1 },
    { id: "nA1", kind: "net" as const, division: "A", place: 1 },
    { id: "nA2", kind: "net" as const, division: "A", place: 2 },
    { id: "nB1", kind: "net" as const, division: "B", place: 1 },
  ];
  const s = (kind: "gross" | "net", div: string | null) =>
    kind === "gross" ? ["p1", "p2", "p5", "p6"] : div === "A" ? ["p1", "p2", "p3"] : ["p5", "p4"];
  const w = awardPrizes(prizes, s, "gross");
  assert.equal(w.get("g1"), "p1");
  assert.equal(w.get("nA1"), "p2");
  assert.equal(w.get("nA2"), "p3");
  assert.equal(w.get("nB1"), "p5");
  const n = awardPrizes(prizes, s, "net");
  assert.equal(n.get("nA1"), "p1");
  assert.equal(n.get("g1"), "p6");
});

test("competitors: individual divisions, fourball pairs and scramble teams", async () => {
  const { competitors, leaderboard, prizeStandings, hcpText } = await import("../src/lib/tournament");
  const t = { ...tee, rating: 72, slope: 113 }; // course handicap = index
  const entries = [
    { id: "a", name: "A", index: 4, team_no: 1 },
    { id: "b", name: "B", index: 20, team_no: 1 },
    { id: "c", name: "C", index: 10, team_no: 2 },
    { id: "d", name: "D", index: null, team_no: 2 },
  ];
  const cards = new Map<string, Card>(entries.map((e) => [e.id, parCard()]));
  const divs = [{ name: "A", min: 0, max: 12 }, { name: "B", min: 13, max: 54 }];
  const ind = competitors({ format: "individual", scoring: "stroke", allowance: 95, team_allowances: [], divisions: divs }, t, entries, cards);
  assert.deepEqual(ind.map((c) => [c.hcp, c.division]), [[4, "A"], [19, "B"], [10, "A"], [0, "A"]]);
  assert.equal(ind[3].noIndex, true);
  assert.equal(leaderboard(ind, "net")[0].item.id, "b"); // most strokes, same gross
  assert.deepEqual(prizeStandings(ind, { format: "individual", scoring: "stroke", allowance: 95, team_allowances: [], divisions: divs }, "net", "A"), ["c", "a", "d"]);

  const fb = competitors({ format: "fourball", scoring: "stableford", allowance: 85, team_allowances: [], divisions: [] }, t, entries, cards);
  assert.equal(fb.length, 2);
  assert.equal(fb[0].name, "A & B");
  assert.deepEqual(fb[0].hcps, { a: 3, b: 17 });
  assert.equal(fb[0].result.points, 36 + 17); // B's points are better on every stroke hole

  const sc = competitors({ format: "scramble", scoring: "stroke", allowance: 100, team_allowances: [35, 15], divisions: [] }, t, entries, cards);
  assert.equal(sc[0].hcp, Math.round(4 * 0.35 + 20 * 0.15)); // 4.4 -> 4
  assert.equal(sc[0].result.net, 72 - 4);
  assert.equal(hcpText(-2), "+2");
  assert.equal(hcpText(12), "12");
});

test("latest results card shows the top 5 of each category, and the full field only when there are no categories", async () => {
  const { topOfSections } = await import("../src/lib/paper");
  const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ place: i + 1, name: `P${i + 1}`, points: 40 - i }));
  const withCats = topOfSections([
    { title: "19-36 category", rows: rows(8) },
    { title: "All players", rows: rows(50) },
  ]);
  assert.deepEqual(withCats.map((s) => [s.title, s.rows.length]), [["19-36 category", 5]]);
  const fieldOnly = topOfSections([{ title: "All players", rows: [{ place: "WD", name: "X" }, ...rows(3)] }]);
  assert.deepEqual(fieldOnly[0].rows.map((r) => r.name), ["P1", "P2", "P3"]);
});
