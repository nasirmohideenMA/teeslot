import { test } from "node:test";
import assert from "node:assert/strict";
import { matchGhinRows, parseGhinList, parseIndex } from "../src/lib/ghin-import";

const members = [
  { id: "a", name: "Ravi Shetty", member_no: "PM.12", ghin_number: null },
  { id: "b", name: "Anita Rao", member_no: "PM.13", ghin_number: "1234567" },
  { id: "c", name: "Kiran Pai", member_no: null, ghin_number: null },
  { id: "d", name: "Kiran Pai", member_no: "SM.4", ghin_number: null },
];

test("index values, plus handicaps and GHIN marks", () => {
  assert.equal(parseIndex("14.2"), 14.2);
  assert.equal(parseIndex("+1.4"), -1.4);
  assert.equal(parseIndex("12.4R"), 12.4);
  assert.equal(parseIndex("NH"), null);
  assert.equal(parseIndex("99"), null);
});

test("GHIN club report CSV with a header and 'Last, First' names", () => {
  const rows = parseGhinList('GHIN Number,Golfer Name,Handicap Index\n7654321,"Shetty, Ravi",14.2\n1234567,"Rao, Anita",+1.0\n');
  assert.deepEqual(rows.map((r) => [r.ghin, r.name, r.index]), [["7654321", "Ravi Shetty", 14.2], ["1234567", "Anita Rao", -1]]);
  const m = matchGhinRows(rows, members);
  assert.deepEqual(m.map((r) => [r.memberId, r.how, r.problem]), [["a", "name", null], ["b", "ghin", null]]);
});

test("pasted from a spreadsheet: tabs, member numbers, first and last names", () => {
  const rows = parseGhinList("Member No\tFirst Name\tLast Name\tGHIN\tIndex\nSM.4\tKiran\tPai\t5550001\t22.1\n\tKiran\tPai\t5550002\t9\n");
  const m = matchGhinRows(rows, members);
  assert.equal(m[0].memberId, "d");
  assert.equal(m[0].how, "member no");
  assert.match(m[1].problem!, /Two members/);
  // Member numbers that differ only in digits stay apart.
  const n = matchGhinRows(parseGhinList("Member No,GHIN,Index\nPM 13,9990001,3.3"), members);
  assert.equal(n[0].memberId, "b");
});

test("no header: columns guessed", () => {
  const rows = parseGhinList("Ravi Shetty, 7654321, 14.2\nSomeone Else, 1112223, 5.0");
  const m = matchGhinRows(rows, members);
  assert.equal(m[0].memberId, "a");
  assert.equal(m[0].index, 14.2);
  assert.equal(m[1].problem, "No member found");
});
