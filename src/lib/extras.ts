// Club extras: lessons, academy, driving range, coach pay, notices. Pure functions only, so they are easy to test.
// Money is in paise inside the app; settings that the secretary types are in rupees.

import type { ClubNow } from "./rules";

export type RangeSettings = {
  bays: number; // 0 = range booking off
  slotMin: number;
  open: string; // HH:MM
  close: string; // HH:MM, last slot ends by then
  slotPrice: number; // rupees per bay per slot, before GST
  bucketPrice: number; // rupees per bucket of balls, before GST
  maxBuckets: number;
  windowDays: number; // how many days ahead members can book
};

export type ExtrasSettings = {
  lessonCancelHours: number; // free cancellation up to this many hours before
  lateCancelCharged: boolean; // late cancellations still pay the full fee
  lessonWindowDays: number; // how far ahead lessons can be booked
  range: RangeSettings;
};

export const DEFAULT_EXTRAS: ExtrasSettings = {
  lessonCancelHours: 24,
  lateCancelCharged: true,
  lessonWindowDays: 30,
  range: { bays: 8, slotMin: 30, open: "06:00", close: "19:00", slotPrice: 100, bucketPrice: 80, maxBuckets: 4, windowDays: 7 },
};

export function normalizeExtras(raw: unknown): ExtrasSettings {
  const e = (raw && typeof raw === "object" ? raw : {}) as Partial<ExtrasSettings>;
  return { ...DEFAULT_EXTRAS, ...e, range: { ...DEFAULT_EXTRAS.range, ...(e.range ?? {}) } };
}

// ---------- time helpers ----------

export const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};
export const fromMin = (n: number) => `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;
export const isTime = (s: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
export const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));

/** 0 = Sunday … 6 = Saturday. */
export const weekdayOf = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();

export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Minutes from now (club time) until date + time; negative once it has started. */
export function minutesFromNow(now: ClubNow, date: string, time: string): number {
  const days = Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${now.date}T00:00:00Z`)) / 86400000);
  return days * 1440 + toMin(time) - now.minutes;
}

export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function daysLabel(days: number[]): string {
  if (new Set(days).size === 7) return "Every day";
  const sorted = [...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)); // Monday first
  return sorted.map((d) => WEEKDAYS[d]).join(", ");
}

// ---------- lessons ----------

export type Hours = { weekday: number; start_time: string; end_time: string };
export type Busy = { start_time: string; minutes: number };

/**
 * Start times a coach is free for a lesson of `minutes` on a date: inside their weekly hours,
 * not overlapping another lesson, and not already started. Starts every 30 minutes
 * (or every lesson length if that is shorter).
 */
export function lessonSlots(hours: Hours[], date: string, minutes: number, busy: Busy[], now: ClubNow): string[] {
  const wd = weekdayOf(date);
  const step = Math.min(30, minutes);
  const out = new Set<string>();
  for (const h of hours.filter((x) => x.weekday === wd)) {
    for (let t = toMin(h.start_time); t + minutes <= toMin(h.end_time); t += step) {
      const clash = busy.some((b) => t < toMin(b.start_time) + b.minutes && toMin(b.start_time) < t + minutes);
      if (!clash && minutesFromNow(now, date, fromMin(t)) > 0) out.add(fromMin(t));
    }
  }
  return [...out].sort();
}

/** Can a lesson still be cancelled, and would it count as late (inside the cutoff)? */
export function lessonCancel(s: ExtrasSettings, now: ClubNow, date: string, time: string) {
  const left = minutesFromNow(now, date, time);
  return { allowed: left > 0, late: left < s.lessonCancelHours * 60 };
}

/** Dates from today that lessons can be booked on. */
export function lessonDates(s: ExtrasSettings, today: string): string[] {
  return Array.from({ length: Math.max(1, s.lessonWindowDays) }, (_, i) => addDays(today, i));
}

// ---------- academy ----------

export type BatchDates = { days: number[]; start_date: string; end_date: string };

/** Every session date of a batch, in order. */
export function batchSessions(b: BatchDates): string[] {
  const out: string[] = [];
  for (let d = b.start_date; d <= b.end_date; d = addDays(d, 1)) if (b.days.includes(weekdayOf(d))) out.push(d);
  return out;
}

/** Months a batch runs in, as YYYY-MM. */
export function batchMonths(b: Pick<BatchDates, "start_date" | "end_date">): string[] {
  const out: string[] = [];
  let [y, m] = b.start_date.slice(0, 7).split("-").map(Number);
  const end = b.end_date.slice(0, 7);
  for (;;) {
    const ym = `${y}-${String(m).padStart(2, "0")}`;
    if (ym > end) break;
    out.push(ym);
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  }
  return out;
}

/**
 * Fee periods that should be billed by `today` for a batch: "term" once for term fees,
 * or each month from the later of the batch start and the enrolment month, up to this month.
 */
export function feePeriodsDue(
  b: Pick<BatchDates, "start_date" | "end_date"> & { fee_mode: "term" | "monthly" },
  enrolledOn: string,
  today: string,
): string[] {
  if (b.fee_mode === "term") return ["term"];
  const from = enrolledOn.slice(0, 7);
  const upto = today.slice(0, 7);
  return batchMonths(b).filter((m) => m >= from && m <= upto);
}

/** Last day of a month, e.g. "2026-02" -> "2026-02-28". */
export function monthEnd(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

export function monthLabel(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }).format(Date.UTC(y, m - 1, 1));
}

/** The session date to show by default when marking attendance: today if it is a session, else the latest past one. */
export function defaultSession(sessions: string[], today: string): string | null {
  if (!sessions.length) return null;
  const past = sessions.filter((d) => d <= today);
  return past.length ? past[past.length - 1] : sessions[0];
}

// ---------- driving range ----------

export function rangeSlots(r: RangeSettings): string[] {
  const out: string[] = [];
  if (r.slotMin <= 0) return out;
  for (let t = toMin(r.open); t + r.slotMin <= toMin(r.close); t += r.slotMin) out.push(fromMin(t));
  return out;
}

/** Price of a range booking in paise, before GST: the bay for one slot plus any buckets. */
export function rangePrice(r: RangeSettings, buckets: number): number {
  return Math.round(r.slotPrice * 100) + Math.round(r.bucketPrice * 100) * buckets;
}

/** Bays still free in a slot, given the bays already booked. */
export function freeBays(r: RangeSettings, taken: number[]): number[] {
  return Array.from({ length: r.bays }, (_, i) => i + 1).filter((b) => !taken.includes(b));
}

// ---------- coach pay ----------

export type CoachPay = { pay_mode: "percent" | "fixed"; lesson_share: number; session_mode: "percent" | "fixed"; session_share: number };

/**
 * A coach's pay for a month. lesson_share/session_share are a percent, or paise per lesson / per academy session.
 * Lesson percent is of each lesson fee; academy percent is of the academy fees billed for the coach's batches.
 */
export function coachPayout(c: CoachPay, lessonFees: number[], sessions: number, academyFees: number) {
  const lessonPay =
    c.pay_mode === "percent"
      ? lessonFees.reduce((n, f) => n + Math.round((f * c.lesson_share) / 100), 0)
      : lessonFees.length * c.lesson_share;
  const sessionPay = c.session_mode === "percent" ? Math.round((academyFees * c.session_share) / 100) : sessions * c.session_share;
  return { lessons: lessonFees.length, lessonFees: lessonFees.reduce((a, b) => a + b, 0), lessonPay, sessions, academyFees, sessionPay, total: lessonPay + sessionPay };
}

export function shareLabel(mode: "percent" | "fixed", share: number, per: string): string {
  if (!share) return "none";
  return mode === "percent" ? `${share}%` : `₹${(share / 100).toLocaleString("en-IN")} per ${per}`;
}

// ---------- notices ----------

export const NOTICE_IMAGE_MAX = 100 * 1024;

export type NoticeLike = { pinned: boolean; expires_on: string | null; created_at: string };

export const noticeLive = (n: Pick<NoticeLike, "expires_on">, today: string) => !n.expires_on || n.expires_on >= today;

/** Live notices, pinned first, newest first. */
export function sortNotices<T extends NoticeLike>(list: T[], today: string): T[] {
  return list
    .filter((n) => noticeLive(n, today))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.created_at.localeCompare(a.created_at));
}

// ---------- misc ----------

/** CSV that Excel opens correctly (BOM, quoted cells, CRLF). */
export function toCsv(rows: unknown[][]): string {
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  return "﻿" + rows.map((r) => r.map(esc).join(",")).join("\r\n");
}

/** "120", "₹1,200.50" -> paise. NaN if not a number. */
export function parseRupees(raw: string): number {
  const t = raw.replace(/[₹,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return NaN;
  return Math.round(Number(t) * 100);
}
