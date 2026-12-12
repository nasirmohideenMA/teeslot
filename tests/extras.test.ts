import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addDays,
  batchMonths,
  batchSessions,
  coachPayout,
  daysLabel,
  defaultSession,
  feePeriodsDue,
  freeBays,
  lessonCancel,
  lessonDates,
  lessonSlots,
  minutesFromNow,
  monthEnd,
  normalizeExtras,
  noticeLive,
  parseRupees,
  rangePrice,
  rangeSlots,
  shareLabel,
  sortNotices,
  toCsv,
  weekdayOf,
} from "../src/lib/extras";

const s = normalizeExtras({ lessonCancelHours: 24, lateCancelCharged: true });

test("settings fill in defaults, including nested range settings", () => {
  const e = normalizeExtras({ range: { bays: 4 } });
  assert.equal(e.range.bays, 4);
  assert.equal(e.range.slotMin, 30);
  assert.equal(e.lessonCancelHours, 24);
  assert.equal(normalizeExtras(null).range.bays, 8);
});

test("dates and weekdays", () => {
  assert.equal(weekdayOf("2026-12-13"), 0); // Sunday
  assert.equal(weekdayOf("2026-12-14"), 1);
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2027-03-01", -1), "2027-02-28");
  assert.equal(monthEnd("2028-02"), "2028-02-29");
  assert.equal(daysLabel([0, 6, 1]), "Mon, Sat, Sun");
  assert.equal(daysLabel([0, 1, 2, 3, 4, 5, 6]), "Every day");
  assert.equal(minutesFromNow({ date: "2026-12-12", minutes: 600 }, "2026-12-13", "10:00"), 1440);
});

test("lesson slots stay inside the coach's hours and skip booked lessons", () => {
  const hours = [{ weekday: 1, start_time: "07:00", end_time: "10:00" }];
  const now = { date: "2026-12-12", minutes: 0 };
  // Monday 14 Dec, 60 minute lessons start every 30 minutes, last start 09:00
  assert.deepEqual(lessonSlots(hours, "2026-12-14", 60, [], now), ["07:00", "07:30", "08:00", "08:30", "09:00"]);
  // A lesson at 08:00-09:00 blocks starts 07:30, 08:00, 08:30
  assert.deepEqual(lessonSlots(hours, "2026-12-14", 60, [{ start_time: "08:00", minutes: 60 }], now), ["07:00", "09:00"]);
  // No hours on Tuesday
  assert.deepEqual(lessonSlots(hours, "2026-12-15", 60, [], now), []);
  // Today, after 08:10 only later starts remain
  assert.deepEqual(lessonSlots(hours, "2026-12-14", 60, [], { date: "2026-12-14", minutes: 8 * 60 + 10 }), ["08:30", "09:00"]);
  // 20 minute lessons step every 20 minutes
  assert.equal(lessonSlots([{ weekday: 1, start_time: "07:00", end_time: "08:00" }], "2026-12-14", 20, [], now).length, 3);
});

test("lesson cancellation: free before the cutoff, late inside it, closed once started", () => {
  const now = { date: "2026-12-12", minutes: 9 * 60 };
  assert.deepEqual(lessonCancel(s, now, "2026-12-14", "09:00"), { allowed: true, late: false });
  assert.deepEqual(lessonCancel(s, now, "2026-12-13", "08:00"), { allowed: true, late: true });
  assert.deepEqual(lessonCancel(s, now, "2026-12-12", "09:00"), { allowed: false, late: true });
  assert.equal(lessonDates(normalizeExtras({ lessonWindowDays: 3 }), "2026-12-30").at(-1), "2027-01-01");
});

test("batch sessions are the chosen weekdays within the term", () => {
  const b = { days: [6, 0], start_date: "2026-12-01", end_date: "2026-12-15" };
  assert.deepEqual(batchSessions(b), ["2026-12-05", "2026-12-06", "2026-12-12", "2026-12-13"]);
  assert.equal(defaultSession(batchSessions(b), "2026-12-10"), "2026-12-06");
  assert.equal(defaultSession(batchSessions(b), "2026-12-12"), "2026-12-12");
  assert.equal(defaultSession([], "2026-12-12"), null);
});

test("academy fees: term fee once, monthly fees for each month started", () => {
  const term = { fee_mode: "term" as const, start_date: "2026-11-01", end_date: "2027-02-28" };
  assert.deepEqual(feePeriodsDue(term, "2026-12-10", "2026-12-10"), ["term"]);
  const monthly = { ...term, fee_mode: "monthly" as const };
  assert.deepEqual(batchMonths(monthly), ["2026-11", "2026-12", "2027-01", "2027-02"]);
  // Enrolled in December: nothing for November, December now, January once it comes
  assert.deepEqual(feePeriodsDue(monthly, "2026-12-10", "2026-12-10"), ["2026-12"]);
  assert.deepEqual(feePeriodsDue(monthly, "2026-12-10", "2027-01-01"), ["2026-12", "2027-01"]);
  // After the term, no more months
  assert.deepEqual(feePeriodsDue(monthly, "2026-12-10", "2027-06-01"), ["2026-12", "2027-01", "2027-02"]);
  // Batch not started yet: nothing yet
  assert.deepEqual(feePeriodsDue({ ...monthly, start_date: "2027-01-05" }, "2026-12-10", "2026-12-10"), []);
});

test("range slots, prices and free bays", () => {
  const r = normalizeExtras({ range: { bays: 3, slotMin: 45, open: "06:00", close: "08:30", slotPrice: 100, bucketPrice: 80.5 } }).range;
  assert.deepEqual(rangeSlots(r), ["06:00", "06:45", "07:30"]);
  assert.equal(rangePrice(r, 0), 10000);
  assert.equal(rangePrice(r, 2), 10000 + 2 * 8050);
  assert.deepEqual(freeBays(r, [2]), [1, 3]);
  assert.deepEqual(freeBays(r, [1, 2, 3]), []);
});

test("coach pay: percent of lesson fees, or fixed per lesson and per session", () => {
  const pct = coachPayout({ pay_mode: "percent", lesson_share: 70, session_mode: "fixed", session_share: 50000 }, [150000, 150000], 3, 0);
  assert.equal(pct.lessonPay, 210000);
  assert.equal(pct.sessionPay, 150000);
  assert.equal(pct.total, 360000);
  const fixed = coachPayout({ pay_mode: "fixed", lesson_share: 100000, session_mode: "percent", session_share: 40 }, [150000], 8, 600000);
  assert.equal(fixed.lessonPay, 100000);
  assert.equal(fixed.sessionPay, 240000);
  assert.equal(fixed.lessons, 1);
  assert.equal(shareLabel("percent", 70, "lesson"), "70%");
  assert.equal(shareLabel("fixed", 50000, "session"), "₹500 per session");
  assert.equal(shareLabel("fixed", 0, "session"), "none");
});

test("notices: expired ones hide, pinned come first", () => {
  const list = [
    { id: "a", pinned: false, expires_on: null, created_at: "2026-12-10" },
    { id: "b", pinned: true, expires_on: "2026-12-20", created_at: "2026-12-01" },
    { id: "c", pinned: false, expires_on: "2026-12-11", created_at: "2026-12-11" },
    { id: "d", pinned: false, expires_on: "2026-12-12", created_at: "2026-12-12" },
  ];
  assert.deepEqual(sortNotices(list, "2026-12-12").map((n) => n.id), ["b", "d", "a"]);
  assert.equal(noticeLive({ expires_on: "2026-12-12" }, "2026-12-12"), true);
  assert.equal(noticeLive({ expires_on: "2026-12-11" }, "2026-12-12"), false);
});

test("CSV and rupee parsing", () => {
  assert.equal(toCsv([["a", 'say "hi"'], [1, null]]), '﻿"a","say ""hi"""\r\n"1",""');
  assert.equal(parseRupees("₹1,200.50"), 120050);
  assert.equal(parseRupees("80"), 8000);
  assert.ok(Number.isNaN(parseRupees("abc")));
  assert.ok(Number.isNaN(parseRupees("-5")));
});
