import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_RULES,
  bookableDates,
  blockFor,
  canMemberCancel,
  checkBooking,
  normalizeRules,
  refundsGuestFee,
  slotTimes,
  type BookingCheck,
} from "../src/lib/rules";
import { clubNow } from "../src/lib/time";

const rules = normalizeRules({ intervalMin: 10, windowDays: 7, releaseTime: "06:00", maxUpcoming: 3 });
const base: BookingCheck = {
  rules,
  now: { date: "2026-12-01", minutes: 8 * 60 },
  date: "2026-12-02",
  time: "07:00",
  tee: "1",
  bookerCategory: "Member",
  playerCount: 2,
  guestCount: 0,
  memberDayCounts: [{ name: "You", count: 0 }],
  bookerUpcoming: 0,
  slotTaken: false,
};

test("slot times run from first to last tee at the interval", () => {
  const t = slotTimes(rules, "2026-12-01");
  assert.equal(t[0], "05:30");
  assert.equal(t.at(-1), "18:30");
  assert.equal(t.length, 79);
});

test("furthest day opens at release time", () => {
  assert.equal(bookableDates(rules, { date: "2026-12-01", minutes: 5 * 60 }).length, 7);
  const after = bookableDates(rules, { date: "2026-12-01", minutes: 6 * 60 });
  assert.equal(after.length, 8);
  assert.equal(after.at(-1), "2026-12-08");
});

test("category window overrides the default", () => {
  const r = normalizeRules({ categoryWindowDays: { Junior: 2 } });
  assert.equal(bookableDates(r, { date: "2026-12-01", minutes: 600 }, "Junior").length, 3);
});

test("a normal booking passes", () => {
  assert.deepEqual(checkBooking(base), []);
});

test("rejects taken, blocked, too many players, past and out-of-window", () => {
  assert.ok(checkBooking({ ...base, slotTaken: true }).length);
  assert.ok(checkBooking({ ...base, block: { start_time: "06:00", end_time: "09:00", start_tee: null, reason: "Cup" } }).length);
  assert.ok(checkBooking({ ...base, playerCount: 5 }).length);
  assert.ok(checkBooking({ ...base, date: "2026-12-01", time: "07:00" }).length);
  assert.ok(checkBooking({ ...base, date: "2026-12-15" }).length);
  assert.ok(checkBooking({ ...base, time: "07:05" }).length);
  assert.ok(checkBooking({ ...base, tee: "10" }).length);
});

test("daily and upcoming caps apply to members but staff can override", () => {
  const capped = { ...base, memberDayCounts: [{ name: "You", count: 1 }], bookerUpcoming: 3 };
  assert.equal(checkBooking(capped).length, 2);
  assert.deepEqual(checkBooking({ ...capped, date: "2026-12-20", staffOverride: true }), []);
  assert.ok(checkBooking({ ...capped, slotTaken: true, staffOverride: true }).length);
});

test("blocks match by tee and half-open time range", () => {
  const blocks = [{ start_time: "07:00", end_time: "08:00", start_tee: "3", reason: "Maintenance" }];
  assert.ok(blockFor(blocks, "07:00", "3"));
  assert.equal(blockFor(blocks, "08:00", "3"), undefined);
  assert.equal(blockFor(blocks, "07:30", "1"), undefined);
});

test("members can cancel only before the cutoff", () => {
  const now = { date: "2026-12-01", minutes: 8 * 60 };
  assert.equal(canMemberCancel(DEFAULT_RULES, now, "2026-12-01", "10:00"), true);
  assert.equal(canMemberCancel(DEFAULT_RULES, now, "2026-12-01", "09:59"), false);
});

test("club clock uses India time", () => {
  assert.deepEqual(clubNow("Asia/Kolkata", new Date("2026-11-30T18:45:00Z")), { date: "2026-12-01", minutes: 15 });
});

test("guests per booking are capped, staff included", () => {
  assert.deepEqual(checkBooking({ ...base, playerCount: 4, guestCount: 3 }), []);
  const r = normalizeRules({ maxGuests: 2, maxUpcoming: 3 });
  assert.ok(checkBooking({ ...base, rules: r, playerCount: 4, guestCount: 3 }).length);
});

test("Pilikula defaults: day opens at midnight, no upcoming limit", () => {
  const r = normalizeRules({});
  assert.equal(bookableDates(r, { date: "2026-12-01", minutes: 0 }).at(-1), "2026-12-08");
  assert.deepEqual(checkBooking({ ...base, rules: r, bookerUpcoming: 50 }), []);
  assert.equal(r.maxGuests, 3);
});

test("guest removed inside the cancel limit: fee off by default, kept if the club says so", () => {
  const base = normalizeRules({});
  const now = { date: "2026-12-15", minutes: 6 * 60 }; // 6:00 AM
  assert.equal(base.lateGuestRefund, true);
  assert.equal(refundsGuestFee(base, now, "2026-12-15", "07:00"), true);
  const keep = normalizeRules({ lateGuestRefund: false });
  assert.equal(refundsGuestFee(keep, now, "2026-12-15", "07:00"), false, "inside 2 hours: fee stays");
  assert.equal(refundsGuestFee(keep, now, "2026-12-15", "09:00"), true, "3 hours ahead: fee comes off");
  assert.equal(refundsGuestFee(keep, now, "2026-12-15", "07:00", true), true, "staff can always take it off");
});
