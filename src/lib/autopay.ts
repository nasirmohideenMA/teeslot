// UPI Autopay: what to collect from an active mandate today. Pure functions only.
import { unpaidByLine, type LedgerLine } from "./dashboard";

export type Scope = "dues" | "dues_and_balance";

export const SCOPE_LABELS: Record<Scope, string> = {
  dues: "Yearly dues only",
  dues_and_balance: "Yearly dues and my monthly bill",
};

const DUES = new Set(["joining", "dues", "interest"]);

export type Debit = { kind: "dues" | "monthly"; period: string; amount: number; dueDate: string; capped: boolean };

/**
 * Debits to make today. Dues: each unpaid dues invoice whose due date has come (period = invoice number).
 * Monthly bill (only with "dues_and_balance"): from the 1st of each month, the unpaid running charges
 * (guest fees, green fees, clubhouse...) dated before that month (period = the month billed, "YYYY-MM").
 * Each debit is cut to the mandate's limit. "done" holds "kind|period" keys already collected.
 */
export function autopayDebits(o: {
  lines: (LedgerLine & { doc_no: string })[];
  paid: number;
  today: string;
  scope: Scope;
  maxAmount: number;
  done: Set<string>;
}): Debit[] {
  const unpaid = unpaidByLine(o.lines, o.paid);
  const out: Debit[] = [];
  const cap = (n: number) => ({ amount: Math.min(n, o.maxAmount), capped: n > o.maxAmount });
  for (const l of o.lines) {
    if (l.kind !== "dues" || l.due_date > o.today) continue;
    const left = unpaid.get(l.id) ?? 0;
    if (left <= 0 || o.done.has(`dues|${l.doc_no}`)) continue;
    out.push({ kind: "dues", period: l.doc_no, dueDate: l.due_date, ...cap(left) });
  }
  if (o.scope === "dues_and_balance") {
    const monthStart = `${o.today.slice(0, 7)}-01`;
    const billed = previousMonth(o.today);
    const running = o.lines
      .filter((l) => l.total > 0 && !DUES.has(l.kind) && l.due_date < monthStart)
      .reduce((n, l) => n + (unpaid.get(l.id) ?? 0), 0);
    if (running > 0 && !o.done.has(`monthly|${billed}`))
      out.push({ kind: "monthly", period: billed, dueDate: monthStart, ...cap(running) });
  }
  return out;
}

/** "2026-12-12" -> "2026-11". */
export function previousMonth(date: string): string {
  const [y, m] = date.split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}
