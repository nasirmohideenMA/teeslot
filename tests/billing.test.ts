import { test } from "node:test";
import assert from "node:assert/strict";
import {
  accountStatus,
  aprilDues,
  financialYear,
  gstOn,
  interestFor,
  lastAnniversary,
  normalizeBilling,
  parseFees,
  formatMoney,
  paiseFromInput,
  formatMoneyShort,
} from "../src/lib/billing";

const s = normalizeBilling({ graceDays: 30, lateInterestPct: 1.5, balanceCap: 10000 });

test("financial year runs April to March", () => {
  assert.equal(financialYear("2026-12-12"), "2026-27");
  assert.equal(financialYear("2027-03-31"), "2026-27");
  assert.equal(financialYear("2027-04-01"), "2027-28");
});

test("new joiners pay dues for the months left in the year", () => {
  assert.deepEqual(aprilDues(1200000, "2020-01-01", "2026-27"), { amount: 1200000, dueDate: "2026-04-01", months: 12 });
  assert.equal(aprilDues(1200000, "2026-12-12", "2026-27").months, 4); // Dec, Jan, Feb, Mar
  assert.equal(aprilDues(1200000, "2026-12-12", "2026-27").amount, 400000);
  assert.equal(aprilDues(1200000, "2027-03-05", "2026-27").months, 1);
});

test("anniversary is the latest one on or before today, never the join date", () => {
  assert.equal(lastAnniversary("2015-06-01", "2026-12-12"), "2026-06-01");
  assert.equal(lastAnniversary("2015-12-20", "2026-12-12"), "2025-12-20");
  assert.equal(lastAnniversary("2026-06-01", "2026-12-12"), null);
});

test("GST and money formatting", () => {
  assert.equal(gstOn(100000, 18), 18000);
  assert.equal(formatMoney(118000), "₹1,180");
  assert.equal(formatMoney(123456), "₹1,234.56");
});

test("payments clear the oldest charges first; unpaid dues after grace are overdue", () => {
  const lines = [
    { kind: "dues", total: 1416000, due_date: "2026-04-01" },
    { kind: "guest_fee", total: 118000, due_date: "2026-11-01" },
  ];
  const st = accountStatus(lines, 1000000, "2026-12-12", s);
  assert.equal(st.balance, 534000);
  assert.equal(st.overdueDues, 416000);
  assert.match(st.blocked!, /dues/);
  // Paid in full: nothing overdue, guest fee under the cap.
  assert.equal(accountStatus(lines, 1416000, "2026-12-12", s).blocked, null);
  // Within grace: not overdue yet.
  assert.equal(accountStatus([{ kind: "dues", total: 100, due_date: "2026-12-01" }], 0, "2026-12-12", s).overdueDues, 0);
});

test("credit notes count like payments", () => {
  const lines = [
    { kind: "dues", total: 50000, due_date: "2026-04-01" },
    { kind: "credit_note", total: -50000, due_date: "2026-05-01" },
  ];
  const st = accountStatus(lines, 0, "2026-12-12", s);
  assert.equal(st.balance, 0);
  assert.equal(st.blocked, null);
});

test("guest fees above the club's cap block booking", () => {
  const lines = [{ kind: "guest_fee", total: 1_100_000, due_date: "2026-12-01" }];
  assert.match(accountStatus(lines, 0, "2026-12-12", s).blocked!, /limit/);
  assert.equal(accountStatus(lines, 0, "2026-12-12", normalizeBilling({})).blocked, null);
});

test("interest is charged on overdue dues only, not on earlier interest", () => {
  const lines = [
    { kind: "dues", total: 1000000, due_date: "2026-04-01" },
    { kind: "interest", total: 15000, due_date: "2026-06-01" },
  ];
  const st = accountStatus(lines, 0, "2026-12-12", s);
  assert.equal(st.overdueBase, 1000000);
  assert.equal(interestFor(st.overdueBase, s), 15000);
});

test("fee list parses from the settings box", () => {
  assert.deepEqual(parseFees("Life Member: 0, 12,000\nJunior: 5000, 3000\nbad line"), {
    "Life Member": { joining: 0, yearly: 12000 },
    Junior: { joining: 5000, yearly: 3000 },
  });
});

test("typed amounts: minus signs, letters and huge numbers are refused, not quietly changed", () => {
  assert.equal(paiseFromInput("1500"), 150000);
  assert.equal(paiseFromInput("₹1,500.50"), 150050);
  assert.equal(paiseFromInput(" 12.5 "), 1250);
  assert.equal(paiseFromInput(""), 0);
  assert.ok(Number.isNaN(paiseFromInput("-50")));
  assert.ok(Number.isNaN(paiseFromInput("abc")));
  assert.ok(Number.isNaN(paiseFromInput("12.345")));
  assert.ok(Number.isNaN(paiseFromInput("99999999")));
  assert.equal(paiseFromInput("10000000"), 1_00_00_000_00);
});

test("summary tiles show big totals short", () => {
  assert.equal(formatMoneyShort(1_27_703_588), "₹12.8 lakh");
  assert.equal(formatMoneyShort(2_50_00_000_00), "₹2.5 crore");
  assert.equal(formatMoneyShort(84_480), "₹845");
});
