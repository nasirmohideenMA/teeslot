import "server-only";
import { db } from "../db";
import { autopayDebits, type Scope } from "../autopay";
import { debit } from "../autopay-provider";
import { formatMoney } from "../billing";
import { notify } from "../notify";
import { clubNow } from "../time";

/**
 * Accounts jobs, run once a day (and safe to run more often). For every active UPI Autopay mandate,
 * collects the dues invoices that have fallen due and, with "dues and monthly bill", last month's
 * running balance. Each invoice or month is collected once. In test mode no money moves.
 */
export async function runAccountsJobs(clubId: string, nowISO: string) {
  const [club] = await db()`select id, name, timezone from clubs where id = ${clubId}`;
  if (!club) return { debits: 0, amount: 0, failed: 0 };
  const today = clubNow(club.timezone, new Date(nowISO)).date;
  const mandates = await db()`
    select a.id, a.account_id, a.scope, a.max_amount, a.gateway_ref, a.mode from autopay_mandates a
    join members m on m.id = a.account_id
    where a.club_id = ${clubId} and a.status = 'active' and m.active`;
  let debits = 0;
  let amount = 0;
  let failed = 0;
  for (const m of mandates) {
    const [lines, [paid], done] = await Promise.all([
      db()`select id, doc_no, kind, total, to_char(due_date, 'YYYY-MM-DD') as due_date from charges where account_id = ${m.account_id}`,
      db()`select coalesce(sum(amount), 0)::int as n from payments where account_id = ${m.account_id} and status = 'paid'`,
      db()`select kind, period from autopay_attempts where mandate_id = ${m.id} and status = 'success'`,
    ]);
    const todo = autopayDebits({
      lines: lines as never,
      paid: paid.n,
      today,
      scope: m.scope as Scope,
      maxAmount: m.max_amount,
      done: new Set(done.map((d) => `${d.kind}|${d.period}`)),
    });
    for (const d of todo) {
      const what = d.kind === "dues" ? `dues invoice ${d.period}` : `club bill for ${d.period}`;
      const r = await debit({ mandateId: m.id, gatewayRef: m.gateway_ref, amount: d.amount, description: what, attemptKey: `${d.kind}-${d.period}` });
      await db().begin(async (tx) => {
        let paymentId: string | null = null;
        if (r.ok) {
          const [p] = await tx`insert into payments (club_id, account_id, amount, method, reference, status)
            values (${clubId}, ${m.account_id}, ${d.amount}, 'upi', ${r.reference}, 'paid') returning id`;
          paymentId = p.id;
        }
        await tx`
          insert into autopay_attempts (club_id, mandate_id, account_id, kind, period, due_date, amount, status, payment_id, reference, note)
          values (${clubId}, ${m.id}, ${m.account_id}, ${d.kind}, ${d.period}, ${d.dueDate}, ${d.amount}, ${r.ok ? "success" : "failed"},
                  ${paymentId}, ${r.reference}, ${r.note ?? (d.capped ? "Cut to the mandate limit" : null)})
          on conflict (mandate_id, kind, period) do update set
            status = excluded.status, payment_id = excluded.payment_id, reference = excluded.reference,
            note = excluded.note, amount = excluded.amount, created_at = now()
          where autopay_attempts.status = 'failed'`;
        await notify(
          {
            clubId,
            memberId: m.account_id,
            kind: r.ok ? "autopay_paid" : "autopay_failed",
            body: r.ok
              ? `${club.name}: ${formatMoney(d.amount)} for your ${what} was paid by UPI Autopay${m.mode === "test" ? " (test, no money taken)" : ""}. Ref ${r.reference}.`
              : `${club.name}: UPI Autopay could not collect ${formatMoney(d.amount)} for your ${what}. Please pay in the app or at the desk.`,
          },
          tx,
        );
      });
      if (r.ok) {
        debits++;
        amount += d.amount;
      } else failed++;
    }
  }
  return { debits, amount, failed };
}
