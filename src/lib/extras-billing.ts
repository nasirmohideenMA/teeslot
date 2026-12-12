import "server-only";
import type postgres from "postgres";
import type { Club } from "./data";
import { addCharge } from "./ledger";
import { gstOn } from "./billing";
import { feePeriodsDue, monthLabel } from "./extras";

type Sql = postgres.Sql | postgres.TransactionSql;

/** Something a non-member owes the club, paid at the desk (or online when that is switched on). */
export async function addVisitorFee(
  tx: Sql,
  club: Club,
  f: { visitorId: string; kind: "lesson" | "academy"; description: string; amount: number },
) {
  const [row] = await tx`
    insert into visitor_fees (club_id, visitor_id, kind, description, amount, gst)
    values (${club.id}, ${f.visitorId}, ${f.kind}, ${f.description}, ${f.amount}, ${gstOn(f.amount, club.billing.gstRate)})
    returning id`;
  return row.id as string;
}

/**
 * Bill every academy fee that is due for one enrolment: the term fee once, or each month of a monthly batch
 * up to this month. Members' fees go on their family bill; non-members' fees are paid at the desk.
 * Safe to run again: each period is billed once (academy_fees is unique per enrolment and period).
 */
export async function billEnrolment(tx: Sql, club: Club, today: string, enrolmentId: string) {
  const [e] = await tx`
    select e.id, e.member_id, e.visitor_id, e.student_name, to_char(e.created_at, 'YYYY-MM-DD') as enrolled_on,
           coalesce(m.family_of, m.id) as account_id,
           b.name as batch_name, b.fee, b.fee_mode, to_char(b.start_date, 'YYYY-MM-DD') as start_date,
           to_char(b.end_date, 'YYYY-MM-DD') as end_date
    from enrolments e join batches b on b.id = e.batch_id left join members m on m.id = e.member_id
    where e.id = ${enrolmentId} and e.club_id = ${club.id} and e.status = 'active'`;
  if (!e || e.fee <= 0) return 0;
  let billed = 0;
  for (const period of feePeriodsDue(e as never, e.enrolled_on, today)) {
    const [slot] = await tx`
      insert into academy_fees (club_id, enrolment_id, period, amount) values (${club.id}, ${e.id}, ${period}, ${e.fee})
      on conflict (enrolment_id, period) do nothing returning id`;
    if (!slot) continue;
    const description = `Academy: ${e.batch_name}, ${period === "term" ? "term fee" : monthLabel(period)} (${e.student_name})`;
    if (e.member_id) {
      const chargeId = await addCharge(tx, club, today, {
        accountId: e.account_id,
        memberId: e.member_id,
        kind: "academy",
        description,
        amount: e.fee,
        period: period === "term" ? undefined : period,
      });
      await tx`update academy_fees set charge_id = ${chargeId} where id = ${slot.id}`;
    } else {
      const feeId = await addVisitorFee(tx, club, { visitorId: e.visitor_id, kind: "academy", description, amount: e.fee });
      await tx`update academy_fees set fee_id = ${feeId} where id = ${slot.id}`;
    }
    billed++;
  }
  return billed;
}
