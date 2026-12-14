// Billing rules. Pure functions only, so they are easy to test.
// Money inside the app is in paise (integers). Settings are entered in rupees.

export type CategoryFees = { joining: number; yearly: number }; // rupees, before GST

export type BillingSettings = {
  gstin: string;
  legalName: string; // name printed on invoices, e.g. the trust that runs the club
  address: string;
  gstRate: number; // percent, 0 if the club is not GST registered
  sacCode: string; // service code printed on invoices
  duesMode: "april" | "anniversary"; // 1 April for everyone (pro-rata for joiners) or each member's join date
  graceDays: number; // days after the due date before booking is blocked
  lateInterestPct: number; // percent per month on overdue dues, 0 = none
  balanceCap: number; // rupees of unpaid guest fees and other charges before booking is blocked, 0 = no cap
  convenienceFeePct: number; // added to online payments, paid by the member
  fees: Record<string, CategoryFees>; // by member category
};

export const DEFAULT_BILLING: BillingSettings = {
  gstin: "",
  legalName: "",
  address: "",
  gstRate: 18,
  sacCode: "999652",
  duesMode: "april",
  graceDays: 30,
  lateInterestPct: 0,
  balanceCap: 0,
  convenienceFeePct: 2,
  fees: {},
};

export function normalizeBilling(raw: unknown): BillingSettings {
  const b = (raw && typeof raw === "object" ? raw : {}) as Partial<BillingSettings>;
  return { ...DEFAULT_BILLING, ...b, fees: { ...(b.fees ?? {}) } };
}

export const rupeesToPaise = (r: number) => Math.round(r * 100);

/** Largest amount a form accepts: ₹1 crore (keeps a slipped finger from recording a huge payment). */
export const MAX_AMOUNT_PAISE = 1_00_00_000_00;

/**
 * A rupee amount typed into a form, in paise. Allows "₹1,500.50" and spaces; empty is 0.
 * Anything else (minus signs, letters, more than 2 decimals, over ₹1 crore) gives NaN, so the form can ask again.
 */
export function paiseFromInput(v: unknown): number {
  const t = String(v ?? "").replace(/[₹,\s]/g, "");
  if (t === "") return 0;
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return NaN;
  const p = Math.round(Number(t) * 100);
  return p > MAX_AMOUNT_PAISE ? NaN : p;
}

/** Big totals for summary tiles: "₹12.8 lakh", "₹1.2 crore", or whole rupees below a lakh. */
export function formatMoneyShort(paise: number): string {
  const r = Math.round(paise / 100);
  const one = (n: number) => n.toLocaleString("en-IN", { maximumFractionDigits: 1 });
  if (Math.abs(r) >= 1_00_00_000) return `₹${one(r / 1_00_00_000)} crore`;
  if (Math.abs(r) >= 1_00_000) return `₹${one(r / 1_00_000)} lakh`;
  return `₹${r.toLocaleString("en-IN")}`;
}

export function formatMoney(paise: number): string {
  const r = paise / 100;
  return `₹${r.toLocaleString("en-IN", { minimumFractionDigits: r % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
}

export function gstOn(amountPaise: number, ratePct: number): number {
  return Math.round((amountPaise * ratePct) / 100);
}

/** Indian financial year label for a date, e.g. 2026-12-12 -> "2026-27". */
export function financialYear(date: string): string {
  const [y, m] = date.split("-").map(Number);
  const start = m >= 4 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
}

export function fyStart(fy: string): string {
  return `${fy.slice(0, 4)}-04-01`;
}

/** Yearly dues for a member in this financial year, cut pro-rata by whole months if they joined during it. */
export function aprilDues(yearlyPaise: number, joinedOn: string, fy: string): { amount: number; dueDate: string; months: number } {
  const start = fyStart(fy);
  if (joinedOn <= start) return { amount: yearlyPaise, dueDate: start, months: 12 };
  const [jy, jm] = joinedOn.split("-").map(Number);
  const months = 12 - ((jy - Number(fy.slice(0, 4))) * 12 + jm - 4);
  return { amount: Math.round((yearlyPaise * Math.max(0, months)) / 12), dueDate: joinedOn, months: Math.max(0, months) };
}

/** The member's most recent join anniversary on or before today, or null before their first one. */
export function lastAnniversary(joinedOn: string, today: string): string | null {
  const [, m, d] = joinedOn.split("-");
  const ty = Number(today.slice(0, 4));
  for (const y of [ty, ty - 1]) {
    const day = m === "02" && d === "29" ? "28" : d;
    const a = `${y}-${m}-${day}`;
    if (a <= today && a > joinedOn) return a;
  }
  return null;
}

export function addDaysISO(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export type Line = { kind: string; total: number; due_date: string };

const DUES_KINDS = new Set(["joining", "dues", "interest"]);

export type AccountStatus = {
  balance: number; // paise owed (negative = in credit)
  overdueDues: number; // paise of joining fee, dues and interest past the grace period
  overdueBase: number; // overdue dues excluding interest, what interest is charged on
  blocked: string | null; // why booking is blocked, or null
};

/**
 * Payments and credit notes clear the oldest charges first. Whatever is still unpaid on a
 * dues charge after its grace period is overdue.
 */
export function accountStatus(lines: Line[], paid: number, today: string, s: BillingSettings): AccountStatus {
  const credits = lines.filter((l) => l.total < 0).reduce((n, l) => n - l.total, 0);
  const debits = lines.filter((l) => l.total > 0).sort((a, b) => a.due_date.localeCompare(b.due_date));
  const balance = debits.reduce((n, l) => n + l.total, 0) - credits - paid;
  let pot = paid + credits;
  let overdueDues = 0;
  let overdueBase = 0;
  let runningUnpaid = 0;
  for (const l of debits) {
    const cleared = Math.min(pot, l.total);
    pot -= cleared;
    const unpaid = l.total - cleared;
    if (!unpaid) continue;
    if (DUES_KINDS.has(l.kind)) {
      if (addDaysISO(l.due_date, s.graceDays) < today) {
        overdueDues += unpaid;
        if (l.kind !== "interest") overdueBase += unpaid;
      }
    } else runningUnpaid += unpaid;
  }
  let blocked: string | null = null;
  if (overdueDues > 0) blocked = `Your club dues of ${formatMoney(overdueDues)} are overdue.`;
  else if (s.balanceCap > 0 && runningUnpaid > rupeesToPaise(s.balanceCap))
    blocked = `Your unpaid balance of ${formatMoney(runningUnpaid)} is over the club's limit.`;
  return { balance, overdueDues, overdueBase, blocked };
}

/** Monthly late interest on overdue dues (not on earlier interest). */
export function interestFor(overdueBase: number, s: BillingSettings): number {
  return s.lateInterestPct > 0 ? Math.round((overdueBase * s.lateInterestPct) / 100) : 0;
}

/** Convenience fee added on top of an online payment. */
export function convenienceFee(amountPaise: number, s: BillingSettings): number {
  return Math.round((amountPaise * s.convenienceFeePct) / 100);
}

/** "Category: joining, yearly" lines -> fees map. */
export function parseFees(text: string): Record<string, CategoryFees> {
  const out: Record<string, CategoryFees> = {};
  for (const line of text.split("\n")) {
    const i = line.lastIndexOf(":");
    if (i < 0) continue;
    const name = line.slice(0, i).trim();
    // "0, 12,000" -> [0, 12000]: numbers are separated by a comma and a space.
    const [joining, yearly] = line
      .slice(i + 1)
      .split(/[,;]\s+|\s+/)
      .filter(Boolean)
      .map((s) => Number(s.replace(/[^\d.]/g, "")));
    if (name && Number.isFinite(joining) && Number.isFinite(yearly)) out[name] = { joining, yearly };
  }
  return out;
}

export function feesToText(fees: Record<string, CategoryFees>): string {
  return Object.entries(fees)
    .map(([k, v]) => `${k}: ${v.joining}, ${v.yearly}`)
    .join("\n");
}
