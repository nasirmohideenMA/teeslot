import { test } from "node:test";
import assert from "node:assert/strict";
import { checkRsvp, parseGuestNames, placesLeft, repliesOpen, rsvpAmount } from "../src/lib/club-events";
import { checkJoin, freeTimesInWindow, suggestPartners, usualTeeTime } from "../src/lib/games";
import { matchResult, orderOfMerit, parseScale, pointsFor, seasonRecord } from "../src/lib/leagues";
import { revenueByKind, teeSheetUse, unpaidByLine, weekdayOf } from "../src/lib/dashboard";
import { autopayDebits, previousMonth } from "../src/lib/autopay";
import {
  buildTallyCsv,
  buildTallyXml,
  chargeEntries,
  normalizeAccounts,
  parseLedgerMap,
  splitGst,
  xmlEscape,
  type TallyCharge,
  type TallyPayment,
} from "../src/lib/tally";
import { checkDocument, namesMatch, nextStatus, normalizeMembership, sniffType, statusText } from "../src/lib/membership";
import { normalizeRules } from "../src/lib/rules";

// ---------- events ----------

test("event price adds member, family and guests", () => {
  const e = { price_member: 50000, price_family: 30000, price_guest: 80000 };
  assert.equal(rsvpAmount(e, 0, 0), 50000);
  assert.equal(rsvpAmount(e, 2, 1), 50000 + 60000 + 80000);
});

test("replies close after the reply-by day", () => {
  assert.equal(repliesOpen("2026-12-20", "2026-12-20"), true);
  assert.equal(repliesOpen("2026-12-20", "2026-12-21"), false);
});

test("places and the RSVP check", () => {
  assert.equal(placesLeft(0, 99), Infinity);
  assert.equal(placesLeft(10, 8), 2);
  const base = { status: "open" as const, eventDate: "2026-12-25", rsvpBy: "2026-12-20", today: "2026-12-12", capacity: 10, taken: 8, people: 2 };
  assert.equal(checkRsvp(base), null);
  assert.match(checkRsvp({ ...base, people: 3 })!, /only 2 places/);
  assert.match(checkRsvp({ ...base, taken: 10, people: 1 })!, /full/);
  assert.match(checkRsvp({ ...base, today: "2026-12-21" })!, /closed/);
  assert.equal(checkRsvp({ ...base, today: "2026-12-21", people: 5, staff: true }), null);
  assert.match(checkRsvp({ ...base, status: "cancelled" })!, /cancelled/);
});

test("guest names from a comma or line separated list", () => {
  assert.deepEqual(parseGuestNames("Anil,  Priya   Rao \n\n Sam"), ["Anil", "Priya Rao", "Sam"]);
});

// ---------- find a game ----------

test("usual tee time is the median", () => {
  assert.equal(usualTeeTime([]), null);
  assert.equal(usualTeeTime([420, 360, 900]), 420);
  assert.equal(usualTeeTime([360, 420]), 390);
});

test("partners are ranked by handicap and tee time", () => {
  const me = { id: "me", index: 12, usualMinutes: 6 * 60 };
  const others = [
    { id: "me", name: "Me", index: 12, usualMinutes: 360, rounds: 3 },
    { id: "a", name: "Close", index: 13, usualMinutes: 6 * 60 + 20, rounds: 5 },
    { id: "b", name: "Afternoon", index: 12, usualMinutes: 15 * 60, rounds: 5 },
    { id: "c", name: "Far", index: 30, usualMinutes: 360, rounds: 5 },
    { id: "d", name: "Unknown", index: null, usualMinutes: null, rounds: 0 },
    { id: "e", name: "Early bird no index", index: null, usualMinutes: 360, rounds: 2 },
  ];
  const s = suggestPartners(me, others);
  assert.deepEqual(s.map((x) => x.id), ["a", "e", "b"]);
  assert.equal(s[0].id, "a");
  assert.ok(s[0].why.includes("similar handicap"));
  assert.ok(!s.some((x) => x.id === "c" || x.id === "d" || x.id === "me"));
});

test("free tee times in a window", () => {
  const times = ["06:00", "06:10", "06:20", "06:30", "07:00"];
  assert.deepEqual(freeTimesInWindow(times, "06:05", "06:30:00", (t) => t === "06:20"), ["06:10", "06:30"]);
});

test("joining a game", () => {
  const c = { players: 3, maxPlayers: 4, alreadyIn: false, date: "2026-12-13", today: "2026-12-12", status: "open" };
  assert.equal(checkJoin(c), null);
  assert.match(checkJoin({ ...c, players: 4 })!, /full/);
  assert.match(checkJoin({ ...c, alreadyIn: true })!, /already/);
  assert.match(checkJoin({ ...c, date: "2026-12-11" })!, /happened/);
});

// ---------- leagues ----------

test("points from the season scale", () => {
  const scale = parseScale("100, 80 65")!;
  assert.deepEqual(scale, [100, 80, 65]);
  assert.equal(pointsFor(1, scale), 100);
  assert.equal(pointsFor(3, scale), 65);
  assert.equal(pointsFor(4, scale), 0);
  assert.equal(pointsFor(0, scale), 0);
  assert.equal(parseScale("100, x"), null);
  assert.equal(parseScale(""), null);
});

test("order of merit totals, sorts and shares ranks", () => {
  const r = (member_id: string, position: number, points: number) => ({ member_id, name: member_id, event_name: "Medal", played_on: "2026-05-01", position, points });
  const table = orderOfMerit([r("ravi", 1, 100), r("anita", 2, 80), r("ravi", 3, 65), r("anita", 1, 100), r("kiran", 2, 80), r("kiran", 2, 80)]);
  assert.deepEqual(table.map((t) => [t.member_id, t.points, t.rank]), [["anita", 180, 1], ["ravi", 165, 2], ["kiran", 160, 3]]);
  assert.equal(table[0].wins, 1);
  assert.equal(table[0].events, 2);
  const tied = orderOfMerit([r("a", 1, 100), r("b", 1, 100)]);
  assert.deepEqual(tied.map((t) => t.rank), [1, 1]);
});

test("order of merit keeps players who are not on the member list apart by name", () => {
  const n = (name: string, position: number, points: number) => ({ member_id: null, name, event_name: "Medal", played_on: "2026-05-01", position, points });
  const table = orderOfMerit([n("Varun", 1, 25), n("Suyog", 2, 20), n("Varun", 3, 15)]);
  assert.deepEqual(table.map((t) => [t.name, t.points, t.member_id]), [["Varun", 40, null], ["Suyog", 20, null]]);
});

test("interclub match result and season record", () => {
  assert.deepEqual(matchResult([{ result: "won" }, { result: "halved" }, { result: "lost" }, { result: "won" }]), { ours: 2.5, theirs: 1.5, result: "won" });
  assert.equal(matchResult([{ result: "won" }, { result: "lost" }]).result, "halved");
  assert.equal(matchResult([]).result, "pending");
  assert.deepEqual(seasonRecord([{ result: "won" }, { result: "lost" }, { result: "won" }, { result: "pending" }]), { played: 3, won: 2, lost: 1, halved: 0 });
});

// ---------- dashboard ----------

test("tee sheet use counts bookable and booked slots", () => {
  const rules = normalizeRules({ intervalMin: 30, startTees: ["1", "10"], weekday: { first: "06:00", last: "07:30" }, weekend: { first: "06:00", last: "07:30" } });
  // 2026-12-07 is a Monday: 4 times x 2 tees = 8 slots, 1 blocked on tee 10 at 07:00 (empty) -> 7.
  const blocks = new Map([["2026-12-07", [{ start_time: "07:00", end_time: "07:30", start_tee: "10", reason: "Repair" }]]]);
  const use = teeSheetUse(rules, ["2026-12-07"], [{ date: "2026-12-07", time: "06:00", tee: "1" }, { date: "2026-12-07", time: "07:30", tee: "10" }], blocks);
  assert.deepEqual(use.total, { label: "All", booked: 2, available: 7 });
  assert.deepEqual(use.byWeekday[0], { label: "Mon", booked: 2, available: 7 });
  assert.equal(use.byWeekday[1].available, 0);
  assert.deepEqual(use.byHour.map((h) => [h.label, h.booked, h.available]), [["6 AM", 1, 4], ["7 AM", 1, 3]]);
  assert.equal(weekdayOf("2026-12-13"), 6); // Sunday
});

test("revenue by kind nets credit notes", () => {
  const r = revenueByKind([{ kind: "dues", amount: 1000 }, { kind: "event", amount: 500 }, { kind: "event", amount: -500 }, { kind: "dues", amount: 300 }]);
  assert.deepEqual(r.map((x) => [x.kind, x.amount]), [["dues", 1300]]);
});

test("unpaid amounts clear the oldest charges first", () => {
  const u = unpaidByLine(
    [
      { id: "1", kind: "dues", total: 1000, due_date: "2026-04-01" },
      { id: "2", kind: "guest_fee", total: 500, due_date: "2026-05-01" },
      { id: "3", kind: "credit_note", total: -200, due_date: "2026-05-02" },
    ],
    900,
  );
  assert.equal(u.get("1"), 0);
  assert.equal(u.get("2"), 400);
});

// ---------- autopay ----------

test("autopay collects due dues and last month's bill, within the limit, once", () => {
  const lines = [
    { id: "1", doc_no: "INV/2026-27/0001", kind: "dues", total: 1416000, due_date: "2026-04-01" },
    { id: "2", doc_no: "INV/2026-27/0002", kind: "guest_fee", total: 118000, due_date: "2026-11-15" },
    { id: "3", doc_no: "INV/2026-27/0003", kind: "event", total: 59000, due_date: "2026-12-05" },
    { id: "4", doc_no: "INV/2026-27/0004", kind: "dues", total: 100000, due_date: "2027-01-01" },
  ];
  const base = { lines, paid: 0, today: "2026-12-12", maxAmount: 2000000, done: new Set<string>() };
  assert.deepEqual(autopayDebits({ ...base, scope: "dues" }), [
    { kind: "dues", period: "INV/2026-27/0001", dueDate: "2026-04-01", amount: 1416000, capped: false },
  ]);
  const both = autopayDebits({ ...base, scope: "dues_and_balance" });
  assert.deepEqual(both[1], { kind: "monthly", period: "2026-11", dueDate: "2026-12-01", amount: 118000, capped: false });
  const capped = autopayDebits({ ...base, scope: "dues", maxAmount: 1000000 });
  assert.equal(capped[0].amount, 1000000);
  assert.equal(capped[0].capped, true);
  const done = autopayDebits({ ...base, scope: "dues_and_balance", done: new Set(["dues|INV/2026-27/0001", "monthly|2026-11"]) });
  assert.deepEqual(done, []);
  const paid = autopayDebits({ ...base, scope: "dues", paid: 1416000 });
  assert.deepEqual(paid, []);
  assert.equal(previousMonth("2027-01-03"), "2026-12");
});

// ---------- Tally ----------

const s = normalizeAccounts({ companyName: "Pilikula Golf Club" });
const inv: TallyCharge = {
  doc_no: "INV/2026-27/0001", date: "2026-12-01", kind: "dues", income_kind: "dues", member: "Ravi Shetty", phone: "9000000001",
  description: "Yearly dues 2026-27", amount: 1200000, gst: 216001, total: 1416001, against: null,
};
const cn: TallyCharge = {
  doc_no: "CN/2026-27/0001", date: "2026-12-02", kind: "credit_note", income_kind: "event", member: "Anita Rao & Co", phone: "9000000002",
  description: "RSVP cancelled", amount: -50000, gst: -9000, total: -59000, against: "INV/2026-27/0002",
};
const pay: TallyPayment = { id: "abcdef12-3456", date: "2026-12-03", member: "Ravi Shetty", phone: "9000000001", amount: 1416001, method: "upi", reference: "UTR1" };

test("ledger settings fill defaults and parse a map", () => {
  assert.equal(normalizeAccounts({ cgst: "  " }).cgst, "Output CGST");
  assert.equal(s.incomeLedgers.dues, "Membership Fees");
  assert.deepEqual(parseLedgerMap("event: Event Income\nbad line\n green_fee : Green Fees "), { event: "Event Income", green_fee: "Green Fees" });
  assert.deepEqual(splitGst(216001), { cgst: 108001, sgst: 108000 });
  assert.equal(xmlEscape(`a&b<"c">'`), "a&amp;b&lt;&quot;c&quot;&gt;&apos;");
});

test("invoice and credit note entries balance", () => {
  for (const c of [inv, cn]) {
    const e = chargeEntries(s, c);
    const dr = e.filter((x) => x.debit).reduce((n, x) => n + x.amount, 0);
    const cr = e.filter((x) => !x.debit).reduce((n, x) => n + x.amount, 0);
    assert.equal(dr, cr);
  }
  const e = chargeEntries(s, cn);
  assert.deepEqual(e[0], { ledger: "Anita Rao & Co (9000000002)", debit: false, amount: 59000 });
  assert.equal(e[1].ledger, "Other Income");
  assert.equal(e[1].debit, true);
});

test("Tally XML has Sales, Credit Note and Receipt vouchers", () => {
  const xml = buildTallyXml(s, [inv, cn], [pay]);
  assert.match(xml, /^<\?xml version="1.0" encoding="UTF-8"\?>\n<ENVELOPE>/);
  assert.match(xml, /<TALLYREQUEST>Import Data<\/TALLYREQUEST>/);
  assert.match(xml, /<SVCURRENTCOMPANY>Pilikula Golf Club<\/SVCURRENTCOMPANY>/);
  assert.match(xml, /<VOUCHER VCHTYPE="Sales" ACTION="Create"[^>]*>\n<DATE>20261201<\/DATE>/);
  assert.match(xml, /<VOUCHER VCHTYPE="Credit Note"/);
  assert.match(xml, /<VOUCHER VCHTYPE="Receipt"/);
  assert.match(xml, /<LEDGERNAME>Ravi Shetty \(9000000001\)<\/LEDGERNAME><ISDEEMEDPOSITIVE>Yes<\/ISDEEMEDPOSITIVE><AMOUNT>-14160.01<\/AMOUNT>/);
  assert.match(xml, /<LEDGERNAME>Membership Fees<\/LEDGERNAME><ISDEEMEDPOSITIVE>No<\/ISDEEMEDPOSITIVE><AMOUNT>12000.00<\/AMOUNT>/);
  assert.match(xml, /<LEDGERNAME>Output CGST<\/LEDGERNAME><ISDEEMEDPOSITIVE>No<\/ISDEEMEDPOSITIVE><AMOUNT>1080.01<\/AMOUNT>/);
  assert.match(xml, /<LEDGERNAME>Output SGST<\/LEDGERNAME><ISDEEMEDPOSITIVE>No<\/ISDEEMEDPOSITIVE><AMOUNT>1080.00<\/AMOUNT>/);
  assert.match(xml, /<LEDGERNAME>Bank<\/LEDGERNAME><ISDEEMEDPOSITIVE>Yes<\/ISDEEMEDPOSITIVE><AMOUNT>-14160.01<\/AMOUNT>/);
  assert.match(xml, /Anita Rao &amp; Co/);
  assert.ok(!xml.includes("Anita Rao & Co"));
  assert.match(xml, /<LEDGER NAME="Ravi Shetty \(9000000001\)" ACTION="Create">/);
  assert.match(xml, /<PARENT>Sundry Debtors<\/PARENT>/);
  // Every voucher's amounts add up to zero.
  for (const v of xml.split("<VOUCHER ").slice(1)) {
    const sum = [...v.matchAll(/<AMOUNT>(-?[\d.]+)<\/AMOUNT>/g)].reduce((n, m) => n + Math.round(Number(m[1]) * 100), 0);
    assert.equal(sum, 0);
  }
  // Tags open and close in order.
  const stack: string[] = [];
  for (const m of xml.replace(/<\?xml[^>]*>/, "").matchAll(/<(\/?)([A-Z.]+)[^>]*?(\/?)>/g)) {
    if (m[3]) continue;
    if (m[1]) assert.equal(stack.pop(), m[2]);
    else stack.push(m[2]);
  }
  assert.equal(stack.length, 0);
});

test("one ledger for all members, and no masters", () => {
  const one = normalizeAccounts({ partyMode: "single", singleParty: "Members Control" });
  const xml = buildTallyXml(one, [inv], []);
  assert.match(xml, /<PARTYLEDGERNAME>Members Control<\/PARTYLEDGERNAME>/);
  assert.ok(!xml.includes("<LEDGER "));
  assert.ok(!xml.includes("SVCURRENTCOMPANY"));
});

test("Tally CSV lists each ledger line", () => {
  const csv = buildTallyCsv(s, [inv], [pay]);
  const lines = csv.replace("﻿", "").split("\r\n");
  assert.equal(lines[0], '"Date","Voucher type","Voucher number","Ledger","Debit","Credit","Narration"');
  assert.equal(lines.length, 1 + 4 + 2);
  assert.equal(lines[1], '"2026-12-01","Sales","INV/2026-27/0001","Ravi Shetty (9000000001)","14160.01","","Yearly dues 2026-27"');
  assert.match(lines[6], /"Receipt","RCPT-ABCDEF12","Ravi Shetty \(9000000001\)","","14160.01"/);
});

// ---------- membership ----------

test("membership settings and statuses", () => {
  assert.equal(normalizeMembership({}).requiredDocs.length, 3);
  assert.deepEqual(normalizeMembership({ requiredDocs: ["Photo", ""] }).requiredDocs, ["Photo"]);
  assert.equal(nextStatus("approved", "pending"), "sponsors");
  assert.equal(nextStatus("approved", "approved"), "committee");
  assert.equal(nextStatus("declined", "approved"), "declined");
  assert.equal(statusText({ status: "sponsors", proposer_status: "approved", seconder_status: "pending" }), "Waiting for the seconder");
  assert.equal(statusText({ status: "approved", proposer_status: "approved", seconder_status: "approved" }), "Approved");
});

test("documents: real type, size limit", () => {
  const pdf = new TextEncoder().encode("%PDF-1.4 hello");
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
  const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
  assert.equal(sniffType(pdf), "application/pdf");
  assert.equal(sniffType(png), "image/png");
  assert.equal(sniffType(jpg), "image/jpeg");
  assert.equal(sniffType(new TextEncoder().encode("MZ...")), null);
  assert.equal(checkDocument("Photo", pdf.length, pdf), null);
  assert.match(checkDocument("Photo", 3 * 1024 * 1024, pdf)!, /2 MB/);
  assert.match(checkDocument("Photo", 5, new TextEncoder().encode("hello"))!, /PDF, JPG or PNG/);
  assert.match(checkDocument("Photo", 0, new Uint8Array())!, /upload/);
});

test("sponsor names match on a whole word", () => {
  assert.equal(namesMatch("ravi", "Ravi Shetty"), true);
  assert.equal(namesMatch("R. Shetty", "Ravi Shetty"), true);
  assert.equal(namesMatch("Anita", "Ravi Shetty"), false);
  assert.equal(namesMatch("", "Ravi Shetty"), false);
});
