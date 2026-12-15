import { test } from "node:test";
import assert from "node:assert/strict";
import { grossOf, scoreHistory, stats, type RoundIn, type TeeSet } from "../src/lib/handicap";

const tee: TeeSet = { id: "b", name: "Blue", rating: 71.9, slope: 128, par: Array(18).fill(4), stroke_index: Array.from({ length: 18 }, (_, i) => i + 1) };
const tees = new Map([["b", tee]]);
const past = (id: string, played_on: string, gross: number, diff: number, hi: number, holes = 18): RoundIn => ({
  id, played_on, holes, start_hole: 1, scores: [], tee_set_id: "b", source: "history", gross_total: gross, adjusted_total: gross, given_diff: diff, given_index: hi,
});

test("past rounds keep the old app's differential and index, and new rounds carry on from them", () => {
  const rounds = [past("a", "2026-08-01", 90, 16, 18.5), past("b", "2026-09-01", 46, 17.7, 18.2, 9), past("c", "2026-10-01", 92, 17.7, 18.0)];
  const h = scoreHistory(rounds, tees);
  assert.deepEqual(h.rounds.map((r) => r.indexAfter), [18.5, 18.2, 18.0]);
  assert.equal(h.index, 18.0);
  assert.equal(h.rounds[1].gross, 46);
  const later = scoreHistory([...rounds, { id: "d", played_on: "2026-11-01", holes: 18, start_hole: 1, scores: Array(18).fill(5), tee_set_id: "b" }], tees);
  assert.ok(later.index != null && later.rounds.at(-1)!.differential != null);
  const st = stats(later.rounds, tees);
  assert.equal(st.best18?.gross, 90); // the 9-hole past round is not an 18-hole score
  assert.equal(st.perHole[0].played, 1); // only rounds with hole scores feed the per-hole averages
  assert.equal(grossOf(rounds[0]), 90);
});
