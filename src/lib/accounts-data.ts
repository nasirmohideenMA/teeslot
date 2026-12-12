import "server-only";
import { db } from "./db";
import { normalizeAccounts, type TallyCharge, type TallyPayment } from "./tally";

export async function accountsSettings(clubId: string) {
  const [r] = await db()`select accounts from clubs where id = ${clubId}`;
  return normalizeAccounts(r?.accounts);
}

/** Invoices, credit notes and paid payments dated from..to (inclusive, club time). */
export async function tallyData(clubId: string, timezone: string, from: string, to: string) {
  const [charges, payments] = await Promise.all([
    db()`
      select c.doc_no, to_char(c.created_at at time zone ${timezone}, 'YYYY-MM-DD') as date, c.kind, coalesce(o.kind, c.kind) as income_kind,
             a.name as member, a.phone, c.description, c.amount, c.gst, c.total, o.doc_no as against
      from charges c join members a on a.id = c.account_id left join charges o on o.id = c.credit_for
      where c.club_id = ${clubId} and (c.created_at at time zone ${timezone})::date between ${from} and ${to}
      order by c.created_at`,
    db()`
      select p.id, to_char(p.created_at at time zone ${timezone}, 'YYYY-MM-DD') as date, a.name as member, a.phone, p.amount, p.method, p.reference
      from payments p join members a on a.id = p.account_id
      where p.club_id = ${clubId} and p.status = 'paid' and (p.created_at at time zone ${timezone})::date between ${from} and ${to}
      order by p.created_at`,
  ]);
  return { charges: charges as unknown as TallyCharge[], payments: payments as unknown as TallyPayment[] };
}
