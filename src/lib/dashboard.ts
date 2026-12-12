// Committee dashboard sums. Pure functions only.
import { blockFor, slotTimes, type Block, type Rules } from "./rules";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export type Use = { label: string; booked: number; available: number };

/** 0 = Monday ... 6 = Sunday. */
export const weekdayOf = (date: string) => (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;

/**
 * How much of the tee sheet was used: bookable slots (every tee time on every starting tee, less blocked ones)
 * and how many of them were booked, by weekday and by hour.
 */
export function teeSheetUse(
  rules: Rules,
  dates: string[],
  booked: { date: string; time: string; tee: string }[],
  blocks: Map<string, Block[]>,
) {
  const isBooked = new Set(booked.map((b) => `${b.date}|${b.time}|${b.tee}`));
  const byDay: Use[] = WEEKDAYS.map((label) => ({ label, booked: 0, available: 0 }));
  const hours = new Map<number, Use>();
  const total: Use = { label: "All", booked: 0, available: 0 };
  for (const date of dates) {
    const dayBlocks = blocks.get(date) ?? [];
    for (const time of slotTimes(rules, date)) {
      for (const tee of rules.startTees) {
        const b = isBooked.has(`${date}|${time}|${tee}`);
        if (!b && blockFor(dayBlocks, time, tee)) continue; // blocked and empty: not bookable
        const h = Number(time.slice(0, 2));
        const hour = hours.get(h) ?? { label: hourLabel(h), booked: 0, available: 0 };
        for (const u of [byDay[weekdayOf(date)], hour, total]) {
          u.available++;
          if (b) u.booked++;
        }
        hours.set(h, hour);
      }
    }
  }
  return { total, byWeekday: byDay, byHour: [...hours.entries()].sort((a, b) => a[0] - b[0]).map(([, u]) => u) };
}

export function hourLabel(h: number): string {
  const suffix = h >= 12 ? "PM" : "AM";
  return `${h % 12 === 0 ? 12 : h % 12} ${suffix}`;
}

export const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

export const KIND_LABELS: Record<string, string> = {
  joining: "Joining fees",
  dues: "Yearly dues",
  interest: "Late interest",
  guest_fee: "Guest fees",
  green_fee: "Green fees",
  buggy: "Buggies",
  caddie: "Caddies",
  entry_fee: "Tournament entries",
  lesson: "Lessons",
  academy: "Academy",
  range: "Driving range",
  clubhouse: "Clubhouse",
  event: "Events",
  other: "Other",
};

/** Net charges (credit notes taken off the kind they reverse) by kind, in paise before GST. */
export function revenueByKind(charges: { kind: string; amount: number }[]) {
  const by = new Map<string, number>();
  for (const c of charges) by.set(c.kind, (by.get(c.kind) ?? 0) + c.amount);
  return [...by.entries()]
    .filter(([, v]) => v !== 0)
    .map(([kind, amount]) => ({ kind, label: KIND_LABELS[kind] ?? kind, amount }))
    .sort((a, b) => b.amount - a.amount);
}

export type LedgerLine = { id: string; kind: string; total: number; due_date: string };

/**
 * What is still unpaid on each charge, clearing payments and credit notes against the oldest charges first
 * (the same order as the member's account).
 */
export function unpaidByLine(lines: LedgerLine[], paid: number): Map<string, number> {
  const credits = lines.filter((l) => l.total < 0).reduce((n, l) => n - l.total, 0);
  const debits = lines.filter((l) => l.total > 0).sort((a, b) => a.due_date.localeCompare(b.due_date) || a.id.localeCompare(b.id));
  let pot = paid + credits;
  const out = new Map<string, number>();
  for (const l of debits) {
    const cleared = Math.min(pot, l.total);
    pot -= cleared;
    out.set(l.id, l.total - cleared);
  }
  return out;
}
