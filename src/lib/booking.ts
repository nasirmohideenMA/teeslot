// Booking extras: guest hours, repeat guests, juniors, reserved times, buggies, waitlist,
// check-in times, reminders and the monthly summary. Pure functions only, so they are easy to test.

import {
  addDays,
  isWeekend,
  minutesUntil,
  toMinutes,
  type CategoryFee,
  type ClubNow,
  type Rules,
  type TimeWindow,
} from "./rules";

export const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const DAY_NAMES_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** 0 = Sunday ... 6 = Saturday. */
export function weekdayOf(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

const TIME = /^([01]?\d|2[0-3]):([0-5]\d)$/;
const pad = (t: string) => (t.length === 4 ? `0${t}` : t);

function parseDays(raw: string): number[] | null {
  const t = raw.trim().toLowerCase();
  if (!t || ["every day", "everyday", "daily", "all", "all days"].includes(t)) return [0, 1, 2, 3, 4, 5, 6];
  if (["weekday", "weekdays", "mon-fri"].includes(t)) return [1, 2, 3, 4, 5];
  if (["weekend", "weekends", "sat-sun", "sat, sun", "sat,sun"].includes(t)) return [0, 6];
  const idx = (s: string) => DAY_NAMES.findIndex((d) => s.trim().slice(0, 3) === d.toLowerCase());
  const out = new Set<number>();
  for (const part of t.split(/[,&/]|\band\b/).map((s) => s.trim()).filter(Boolean)) {
    const range = part.split(/\s*(?:-|to)\s*/);
    if (range.length === 2) {
      const a = idx(range[0]);
      const b = idx(range[1]);
      if (a < 0 || b < 0) return null;
      for (let d = a; ; d = (d + 1) % 7) {
        out.add(d);
        if (d === b) break;
      }
    } else {
      const d = idx(part);
      if (d < 0) return null;
      out.add(d);
    }
  }
  return out.size ? [...out].sort() : null;
}

/**
 * One window per line: "Weekends 05:30-08:00", "Tue 07:00-09:00", "Mon-Fri 14:00-17:00", "Every day 06:00-07:00".
 * Returns the windows and the lines that could not be read.
 */
export function parseWindows(text: string): { windows: TimeWindow[]; bad: string[] } {
  const windows: TimeWindow[] = [];
  const bad: string[] = [];
  for (const line of text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)) {
    const m = line.match(/^(.*?)\s*(\d{1,2}:\d{2})\s*(?:-|to|–)\s*(\d{1,2}:\d{2})$/i);
    const days = m ? parseDays(m[1]) : null;
    if (!m || !days || !TIME.test(m[2]) || !TIME.test(m[3]) || toMinutes(m[3]) <= toMinutes(m[2])) {
      bad.push(line);
      continue;
    }
    windows.push({ days, start: pad(m[2]), end: pad(m[3]) });
  }
  return { windows, bad };
}

export function describeDays(days: number[]): string {
  const key = [...days].sort().join();
  if (key === "0,1,2,3,4,5,6") return "Every day";
  if (key === "1,2,3,4,5") return "Weekdays";
  if (key === "0,6") return "Weekends";
  return [...days].sort().map((d) => DAY_NAMES[d]).join(", ");
}

export function windowsToText(windows: TimeWindow[]): string {
  return windows.map((w) => `${describeDays(w.days)} ${w.start}-${w.end}`).join("\n");
}

export function inWindows(windows: TimeWindow[], date: string, time: string): TimeWindow | undefined {
  const day = weekdayOf(date);
  const t = toMinutes(time);
  return windows.find((w) => w.days.includes(day) && t >= toMinutes(w.start) && t < toMinutes(w.end));
}

/** "Affiliate: 1500, 2000" per line -> { Affiliate: { weekday: 1500, weekend: 2000 } }. */
export function parseCategoryFees(text: string): { fees: Record<string, CategoryFee>; bad: string[] } {
  const fees: Record<string, CategoryFee> = {};
  const bad: string[] = [];
  for (const line of text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)) {
    const m = line.match(/^(.+?)\s*:\s*(\d+(?:\.\d+)?)\s*(?:[,/]\s*(\d+(?:\.\d+)?))?$/);
    if (!m) {
      bad.push(line);
      continue;
    }
    const weekday = Number(m[2]);
    fees[m[1].trim()] = { weekday, weekend: m[3] != null ? Number(m[3]) : weekday };
  }
  return { fees, bad };
}

export function categoryFeesToText(fees: Record<string, CategoryFee>): string {
  return Object.entries(fees)
    .map(([k, v]) => `${k}: ${v.weekday}, ${v.weekend}`)
    .join("\n");
}

/** Green fee in rupees for a player of this category on this date (0 if the category pays none). */
export function greenFeeFor(rules: Rules, category: string, date: string): number {
  const key = Object.keys(rules.greenFees).find((k) => k.toLowerCase() === category.trim().toLowerCase());
  if (!key) return 0;
  const f = rules.greenFees[key];
  return isWeekend(date) ? f.weekend : f.weekday;
}

export function isJunior(rules: Rules, category: string): boolean {
  const c = category.toLowerCase();
  return rules.juniorWords.some((w) => w.trim() && c.includes(w.trim().toLowerCase()));
}

/** The same guest is matched by name and phone if a phone was given, else by name. */
export function guestKey(name: string, phone?: string | null): string {
  const n = name.trim().toLowerCase().replace(/\s+/g, " ");
  const p = (phone ?? "").replace(/\D/g, "").slice(-10);
  return p ? `${n}|${p}` : n;
}

// ---------- buggies ----------

/** How long a buggy is out: about 4h18 for 18 holes, 2h15 for 9. */
export function buggyMinutes(holes: number): number {
  return holes === 9 ? 135 : 258;
}

export type BuggyUse = { time: string; holes: number; buggies: number };

/** Most buggies out at the same moment during a round starting at this time. */
export function buggiesInUse(bookings: BuggyUse[], time: string, holes: number): number {
  const start = toMinutes(time);
  const end = start + buggyMinutes(holes);
  const used = bookings
    .filter((b) => b.buggies > 0)
    .map((b) => ({ s: toMinutes(b.time), e: toMinutes(b.time) + buggyMinutes(b.holes), n: b.buggies }))
    .filter((b) => b.s < end && b.e > start);
  // Peak use is at the start of our round or when one of the others starts.
  const points = [start, ...used.map((b) => b.s).filter((s) => s > start)];
  return Math.max(0, ...points.map((p) => used.filter((b) => b.s <= p && b.e > p).reduce((n, b) => n + b.n, 0)));
}

export function buggiesFree(count: number, bookings: BuggyUse[], time: string, holes: number): number {
  return Math.max(0, count - buggiesInUse(bookings, time, holes));
}

// ---------- extra booking checks ----------

export type ExtraCheck = {
  rules: Rules;
  date: string;
  time: string;
  /** Guests being added, with how many rounds each already plays this month. */
  guests: { name: string; monthCount: number }[];
  junior?: { isJunior: boolean; adultFamilyPlaying: boolean };
  /** A weekly reserved time covering this tee time, if any. */
  reserved?: { name: string; inGroup: boolean } | null;
  buggies?: number;
  buggiesFree?: number;
  caddies?: number;
  players?: number;
};

/** Reasons a member's booking (or change) is not allowed under the club's extra rules. Empty means OK. */
export function extraBookingErrors(c: ExtraCheck): string[] {
  const errors: string[] = [];
  const { rules } = c;
  if (c.reserved && !c.reserved.inGroup) errors.push(`This time is reserved for ${c.reserved.name}.`);
  if (c.guests.length && inWindows(rules.noGuestTimes, c.date, c.time)) {
    const w = inWindows(rules.noGuestTimes, c.date, c.time)!;
    errors.push(`Guests cannot play at this time (${describeDays(w.days).toLowerCase()} ${w.start} to ${w.end}).`);
  }
  if (rules.guestMonthlyLimit > 0) {
    for (const g of c.guests) {
      if (g.monthCount >= rules.guestMonthlyLimit)
        errors.push(
          `${g.name} has already played ${g.monthCount} ${g.monthCount === 1 ? "time" : "times"} as a guest this month (limit ${rules.guestMonthlyLimit}).`,
        );
    }
  }
  if (c.junior?.isJunior && !c.junior.adultFamilyPlaying && !inWindows(rules.juniorTimes, c.date, c.time) && rules.juniorTimes.length) {
    errors.push("Juniors can book on their own only at the junior times. At other times an adult from your family must play with you.");
  }
  if ((c.buggies ?? 0) > 0) {
    if (rules.buggyCount <= 0) errors.push("The club has no buggies to book.");
    else if ((c.buggies ?? 0) > (c.buggiesFree ?? 0))
      errors.push(c.buggiesFree ? `Only ${c.buggiesFree} ${c.buggiesFree === 1 ? "buggy is" : "buggies are"} free at this time.` : "No buggies are free at this time.");
  }
  if ((c.caddies ?? 0) > (c.players ?? Infinity)) errors.push("At most one caddie per player.");
  return errors;
}

// ---------- waitlist ----------

/** Spots still free in a tee time, and how many of those someone else on the waitlist is holding. */
export function spotsForMe(maxPlayers: number, playerCount: number, heldForOthers: number): number {
  return Math.max(0, maxPlayers - playerCount - heldForOthers);
}

/** How many new waitlist offers to make: free spots not already held by an offer. */
export function offersToMake(maxPlayers: number, playerCount: number, activeOffers: number, waiting: number): number {
  return Math.max(0, Math.min(waiting, maxPlayers - playerCount - activeOffers));
}

// ---------- times ----------

/** The evening-before reminder is due from reminderTime on the day before play. */
export function reminderDue(now: ClubNow, playDate: string, reminderTime: string): boolean {
  return playDate === addDays(now.date, 1) && now.minutes >= toMinutes(reminderTime);
}

/** Members can check themselves in from checkinBeforeMin before tee time until an hour after. */
export function checkinState(rules: Rules, now: ClubNow, date: string, time: string): "early" | "open" | "late" {
  const m = minutesUntil(now, date, time);
  if (m > rules.checkinBeforeMin) return "early";
  if (m < -60) return "late";
  return "open";
}

/** A player is "not arrived" once noShowAfterMin have passed after tee time without a check-in. */
export function isLate(rules: Rules, now: ClubNow, date: string, time: string): boolean {
  return minutesUntil(now, date, time) <= -rules.noShowAfterMin;
}

// ---------- monthly summary ----------

export type SummaryRow = { play_date: string; tee_time: string; members: number; guests: number; guest_fees: number };

export type Summary = {
  bookings: number;
  rounds: number;
  guests: number;
  guestFees: number; // paise
  byHour: { hour: number; rounds: number }[];
  byWeekday: { day: number; rounds: number }[];
};

export function summarize(rows: SummaryRow[]): Summary {
  const hours = new Map<number, number>();
  const days = [0, 0, 0, 0, 0, 0, 0];
  let rounds = 0;
  let guests = 0;
  let guestFees = 0;
  for (const r of rows) {
    const n = r.members + r.guests;
    rounds += n;
    guests += r.guests;
    guestFees += r.guest_fees;
    const h = Math.floor(toMinutes(r.tee_time) / 60);
    hours.set(h, (hours.get(h) ?? 0) + n);
    days[weekdayOf(r.play_date)] += n;
  }
  return {
    bookings: rows.length,
    rounds,
    guests,
    guestFees,
    byHour: [...hours.entries()].sort((a, b) => a[0] - b[0]).map(([hour, n]) => ({ hour, rounds: n })),
    // Monday first, like a club calendar.
    byWeekday: [1, 2, 3, 4, 5, 6, 0].map((day) => ({ day, rounds: days[day] })),
  };
}

/** A CSV that opens cleanly in Excel: BOM, quoted cells, CRLF lines. */
export function toCsv(rows: unknown[][]): string {
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  return "﻿" + rows.map((r) => r.map(esc).join(",")).join("\r\n");
}

/** A placeholder mobile number for a member whose data was deleted: starts with 0, so it is never a real number. */
export function placeholderPhone(seed: string, attempt = 0): string {
  let h = 2166136261 + attempt;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return "0" + String(h % 1_000_000_000).padStart(9, "0");
}
