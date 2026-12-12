import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeRules } from "../src/lib/rules";
import {
  buggiesFree,
  buggiesInUse,
  categoryFeesToText,
  checkinState,
  describeDays,
  extraBookingErrors,
  greenFeeFor,
  guestKey,
  inWindows,
  isJunior,
  isLate,
  offersToMake,
  parseCategoryFees,
  parseWindows,
  placeholderPhone,
  reminderDue,
  spotsForMe,
  summarize,
  toCsv,
  weekdayOf,
  windowsToText,
} from "../src/lib/booking";

const rules = normalizeRules({});
// 2026-12-12 is a Saturday, 2026-12-15 a Tuesday.
const SAT = "2026-12-12";
const TUE = "2026-12-15";

test("new settings have safe defaults (all extras off)", () => {
  assert.deepEqual(rules.noGuestTimes, []);
  assert.equal(rules.guestMonthlyLimit, 0);
  assert.deepEqual(rules.juniorWords, ["Junior"]);
  assert.equal(rules.buggyCount, 0);
  assert.equal(rules.waitlistOfferMin, 30);
  assert.equal(rules.reminderTime, "19:00");
});

test("weekday of a date", () => {
  assert.equal(weekdayOf(SAT), 6);
  assert.equal(weekdayOf(TUE), 2);
});

test("parse weekly time windows in plain words", () => {
  const { windows, bad } = parseWindows("Weekends 05:30-08:00\nTue 7:00 - 9:00\nMon-Wed 14:00 to 16:00\nEvery day 06:00-06:30\nnonsense");
  assert.deepEqual(bad, ["nonsense"]);
  assert.deepEqual(windows[0], { days: [0, 6], start: "05:30", end: "08:00" });
  assert.deepEqual(windows[1], { days: [2], start: "07:00", end: "09:00" });
  assert.deepEqual(windows[2].days, [1, 2, 3]);
  assert.equal(windows[3].days.length, 7);
  assert.equal(parseWindows("Sat 09:00-08:00").bad.length, 1, "end before start is rejected");
  assert.equal(windowsToText(windows.slice(0, 2)), "Weekends 05:30-08:00\nTue 07:00-09:00");
  assert.equal(describeDays([1, 2, 3, 4, 5]), "Weekdays");
});

test("windows match day and time, end not included", () => {
  const { windows } = parseWindows("Weekends 05:30-08:00");
  assert.ok(inWindows(windows, SAT, "07:50"));
  assert.equal(inWindows(windows, SAT, "08:00"), undefined);
  assert.equal(inWindows(windows, TUE, "07:00"), undefined);
});

test("guest hours block guests only", () => {
  const r = normalizeRules({ noGuestTimes: parseWindows("Weekends 05:30-08:00").windows });
  const withGuest = extraBookingErrors({ rules: r, date: SAT, time: "07:00", guests: [{ name: "Sam", monthCount: 0 }] });
  assert.match(withGuest[0], /Guests cannot play at this time/);
  assert.deepEqual(extraBookingErrors({ rules: r, date: SAT, time: "07:00", guests: [] }), []);
  assert.deepEqual(extraBookingErrors({ rules: r, date: SAT, time: "08:00", guests: [{ name: "Sam", monthCount: 0 }] }), []);
});

test("repeat guest limit per month, off by default", () => {
  const g = [{ name: "Sam", monthCount: 2 }];
  assert.deepEqual(extraBookingErrors({ rules, date: TUE, time: "07:00", guests: g }), []);
  const r = normalizeRules({ guestMonthlyLimit: 2 });
  assert.match(extraBookingErrors({ rules: r, date: TUE, time: "07:00", guests: g })[0], /Sam has already played 2 times/);
  assert.deepEqual(extraBookingErrors({ rules: r, date: TUE, time: "07:00", guests: [{ name: "Sam", monthCount: 1 }] }), []);
});

test("same guest is matched by name and phone, or by name", () => {
  assert.equal(guestKey(" Sam  Rao ", "+91 98450 12345"), "sam rao|9845012345");
  assert.equal(guestKey("Sam Rao"), "sam rao");
  assert.notEqual(guestKey("Sam Rao", "9845012345"), guestKey("Sam Rao", "9845099999"));
});

test("reserved times are for the group only", () => {
  const e = extraBookingErrors({ rules, date: TUE, time: "07:00", guests: [], reserved: { name: "Ladies", inGroup: false } });
  assert.deepEqual(e, ["This time is reserved for Ladies."]);
  assert.deepEqual(extraBookingErrors({ rules, date: TUE, time: "07:00", guests: [], reserved: { name: "Ladies", inGroup: true } }), []);
});

test("juniors book alone only in junior times, else with a family adult", () => {
  assert.ok(isJunior(rules, "Junior Member"));
  assert.ok(isJunior(rules, "junior"));
  assert.ok(!isJunior(rules, "Life Member"));
  assert.ok(isJunior(normalizeRules({ juniorWords: ["Cadet"] }), "Cadet B"));
  const r = normalizeRules({ juniorTimes: parseWindows("Weekdays 14:00-17:00").windows });
  const alone = { isJunior: true, adultFamilyPlaying: false };
  assert.equal(extraBookingErrors({ rules: r, date: TUE, time: "15:00", guests: [], junior: alone }).length, 0);
  assert.match(extraBookingErrors({ rules: r, date: TUE, time: "07:00", guests: [], junior: alone })[0], /adult from your family/);
  assert.equal(extraBookingErrors({ rules: r, date: TUE, time: "07:00", guests: [], junior: { isJunior: true, adultFamilyPlaying: true } }).length, 0);
  // No junior times set: no restriction.
  assert.equal(extraBookingErrors({ rules, date: TUE, time: "07:00", guests: [], junior: alone }).length, 0);
});

test("green fees by category, weekday and weekend", () => {
  const { fees, bad } = parseCategoryFees("Affiliate: 1500, 2000\nReciprocal: 1000\nbad line");
  assert.deepEqual(bad, ["bad line"]);
  const r = normalizeRules({ greenFees: fees });
  assert.equal(greenFeeFor(r, "Affiliate", TUE), 1500);
  assert.equal(greenFeeFor(r, "affiliate", SAT), 2000);
  assert.equal(greenFeeFor(r, "Reciprocal", SAT), 1000);
  assert.equal(greenFeeFor(r, "Member", SAT), 0);
  assert.equal(categoryFeesToText(fees), "Affiliate: 1500, 2000\nReciprocal: 1000, 1000");
});

test("buggies are busy ~4h18 for 18 holes and 2h15 for 9", () => {
  const out = [
    { time: "06:00", holes: 18, buggies: 2 }, // back 10:18
    { time: "07:00", holes: 9, buggies: 1 }, // back 09:15
  ];
  assert.equal(buggiesInUse(out, "07:30", 18), 3);
  assert.equal(buggiesInUse(out, "09:20", 18), 2);
  assert.equal(buggiesInUse(out, "10:20", 18), 0);
  // A 9-hole round at 04:00 ends 06:15, so it overlaps the 06:00 buggies; an 18-hole one too.
  assert.equal(buggiesInUse(out, "03:40", 9), 0);
  assert.equal(buggiesInUse(out, "04:00", 9), 2);
  assert.equal(buggiesFree(4, out, "07:30", 18), 1);
  assert.equal(buggiesFree(2, out, "07:30", 18), 0);
});

test("buggy and caddie limits", () => {
  const r = normalizeRules({ buggyCount: 3 });
  assert.deepEqual(extraBookingErrors({ rules: r, date: TUE, time: "07:00", guests: [], buggies: 1, buggiesFree: 1 }), []);
  assert.match(extraBookingErrors({ rules: r, date: TUE, time: "07:00", guests: [], buggies: 2, buggiesFree: 1 })[0], /Only 1 buggy is free/);
  assert.match(extraBookingErrors({ rules, date: TUE, time: "07:00", guests: [], buggies: 1, buggiesFree: 0 })[0], /no buggies/);
  assert.match(extraBookingErrors({ rules, date: TUE, time: "07:00", guests: [], caddies: 3, players: 2 })[0], /one caddie per player/);
});

test("waitlist: open spots and offers", () => {
  assert.equal(spotsForMe(4, 3, 0), 1);
  assert.equal(spotsForMe(4, 3, 1), 0, "the free spot is held for someone else");
  assert.equal(spotsForMe(4, 4, 0), 0);
  assert.equal(offersToMake(4, 3, 0, 5), 1);
  assert.equal(offersToMake(4, 3, 1, 5), 0, "already offered: wait for the hold to end");
  assert.equal(offersToMake(4, 0, 0, 2), 2, "whole booking cancelled: offer to two waiting");
  assert.equal(offersToMake(4, 4, 0, 2), 0);
});

test("reminder is due the evening before from the reminder time", () => {
  assert.ok(reminderDue({ date: "2026-12-14", minutes: 19 * 60 }, TUE, "19:00"));
  assert.ok(!reminderDue({ date: "2026-12-14", minutes: 18 * 60 + 59 }, TUE, "19:00"));
  assert.ok(!reminderDue({ date: TUE, minutes: 20 * 60 }, TUE, "19:00"));
});

test("check-in opens 60 minutes before and 'not arrived' after 15", () => {
  const now = { date: TUE, minutes: 7 * 60 };
  assert.equal(checkinState(rules, now, TUE, "08:10"), "early");
  assert.equal(checkinState(rules, now, TUE, "08:00"), "open");
  assert.equal(checkinState(rules, now, TUE, "06:30"), "open");
  assert.equal(checkinState(rules, now, TUE, "05:30"), "late");
  assert.ok(isLate(rules, now, TUE, "06:45"));
  assert.ok(!isLate(rules, now, TUE, "06:50"));
});

test("monthly summary counts rounds by hour and weekday", () => {
  const s = summarize([
    { play_date: SAT, tee_time: "06:10", members: 3, guests: 1, guest_fees: 177000 },
    { play_date: SAT, tee_time: "06:40", members: 4, guests: 0, guest_fees: 0 },
    { play_date: TUE, tee_time: "15:00", members: 2, guests: 0, guest_fees: 0 },
  ]);
  assert.equal(s.bookings, 3);
  assert.equal(s.rounds, 10);
  assert.equal(s.guests, 1);
  assert.equal(s.guestFees, 177000);
  assert.deepEqual(s.byHour, [
    { hour: 6, rounds: 8 },
    { hour: 15, rounds: 2 },
  ]);
  assert.equal(s.byWeekday.find((d) => d.day === 6)!.rounds, 8);
  assert.equal(s.byWeekday[0].day, 1, "Monday first");
});

test("CSV opens in Excel: BOM, quotes, CRLF", () => {
  const csv = toCsv([["Name", "Note"], ['Ravi "R"', "a,b"]]);
  assert.ok(csv.startsWith("﻿"));
  assert.equal(csv.slice(1), '"Name","Note"\r\n"Ravi ""R""","a,b"');
});

test("placeholder phone for deleted members is 10 digits starting with 0", () => {
  const p = placeholderPhone("some-member-id");
  assert.match(p, /^0\d{9}$/);
  assert.notEqual(placeholderPhone("some-member-id", 1), p);
});
