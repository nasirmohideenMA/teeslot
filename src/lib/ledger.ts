import "server-only";
import type postgres from "postgres";
import { db } from "./db";
import type { Club, Member } from "./data";
import {
  accountStatus,
  aprilDues,
  financialYear,
  gstOn,
  interestFor,
  lastAnniversary,
  rupeesToPaise,
  type AccountStatus,
} from "./billing";

type Sql = postgres.Sql | postgres.TransactionSql;

export type Charge = {
  id: string;
  account_id: string;
  member_id: string | null;
  member_name: string | null;
  kind:
    | "joining" | "dues" | "guest_fee" | "interest" | "other" | "credit_note"
    | "green_fee" | "buggy" | "caddie" | "entry_fee" | "lesson" | "academy" | "range" | "clubhouse" | "event";
  description: string;
  amount: number;
  gst_rate: string;
  gst: number;
  total: number;
  doc_no: string;
  period: string | null;
  due_date: string;
  credit_for: string | null;
  credited: boolean;
  created_at: string;
};

export type Payment = {
  id: string;
  amount: number;
  fee: number;
  method: string;
  reference: string | null;
  status: string;
  created_at: string;
  recorded_by_name: string | null;
};

/** The member who pays the bill: the family head, or the member themself. */
export const accountOf = (m: Pick<Member, "id" | "family_of">) => m.family_of ?? m.id;

async function nextDocNo(tx: Sql, clubId: string, prefix: "INV" | "CN", date: string) {
  const series = `${prefix}/${financialYear(date)}`;
  const [r] = await tx`
    insert into doc_counters (club_id, series, last_no) values (${clubId}, ${series}, 1)
    on conflict (club_id, series) do update set last_no = doc_counters.last_no + 1
    returning last_no`;
  return `${series}/${String(r.last_no).padStart(4, "0")}`;
}

type NewCharge = {
  accountId: string;
  memberId?: string | null;
  kind: Exclude<Charge["kind"], "credit_note">;
  description: string;
  amount: number; // paise before GST
  period?: string;
  dueDate?: string;
  bookingPlayerId?: string;
  createdBy?: string;
};

export async function addCharge(tx: Sql, club: Club, today: string, c: NewCharge) {
  const rate = club.billing.gstRate;
  const docNo = await nextDocNo(tx, club.id, "INV", today);
  const [row] = await tx`
    insert into charges (club_id, account_id, member_id, kind, description, amount, gst_rate, gst, doc_no,
                         period, due_date, booking_player_id, created_by)
    values (${club.id}, ${c.accountId}, ${c.memberId ?? null}, ${c.kind}, ${c.description}, ${c.amount}, ${rate},
            ${gstOn(c.amount, rate)}, ${docNo}, ${c.period ?? null}, ${c.dueDate ?? today},
            ${c.bookingPlayerId ?? null}, ${c.createdBy ?? null})
    returning id`;
  return row.id as string;
}

/** Reverse an invoice in full with a credit note. Does nothing if it was already credited. */
export async function creditCharge(tx: Sql, club: Club, today: string, chargeId: string, reason: string, by?: string) {
  const [c] = await tx`
    select * from charges where id = ${chargeId} and club_id = ${club.id} and kind <> 'credit_note'
      and not exists (select 1 from charges x where x.credit_for = charges.id)
    for update`;
  if (!c) return null;
  const docNo = await nextDocNo(tx, club.id, "CN", today);
  const [row] = await tx`
    insert into charges (club_id, account_id, member_id, kind, description, amount, gst_rate, gst, doc_no,
                         due_date, credit_for, created_by)
    values (${club.id}, ${c.account_id}, ${c.member_id}, 'credit_note', ${`${reason} (against ${c.doc_no})`},
            ${-c.amount}, ${c.gst_rate}, ${-c.gst}, ${docNo}, ${today}, ${c.id}, ${by ?? null})
    returning id`;
  return row.id as string;
}

export async function getAccount(club: Club, accountId: string, today: string) {
  const sql = db();
  const [charges, payments, family] = await Promise.all([
    sql`
      select c.*, to_char(c.due_date, 'YYYY-MM-DD') as due_date, m.name as member_name,
             exists (select 1 from charges x where x.credit_for = c.id) as credited
      from charges c left join members m on m.id = c.member_id
      where c.club_id = ${club.id} and c.account_id = ${accountId}
      order by c.created_at desc`,
    sql`
      select p.*, m.name as recorded_by_name from payments p left join members m on m.id = p.recorded_by
      where p.club_id = ${club.id} and p.account_id = ${accountId} and p.status = 'paid'
      order by p.created_at desc`,
    sql`
      select id, name, phone, category, to_char(joined_on, 'YYYY-MM-DD') as joined_on from members
      where club_id = ${club.id} and (id = ${accountId} or family_of = ${accountId}) and active
      order by family_of nulls first, name`,
  ]);
  const paid = payments.reduce((n, p) => n + (p.amount as number), 0);
  const status = accountStatus(charges as unknown as Charge[], paid, today, club.billing);
  return {
    charges: charges as unknown as Charge[],
    payments: payments as unknown as Payment[],
    family: family as unknown as Pick<Member, "id" | "name" | "phone" | "category" | "joined_on">[],
    status,
  };
}

/** Status for every account in the club, for the billing list and overdue view. */
export async function allAccounts(club: Club, today: string) {
  const sql = db();
  const [members, charges, paid] = await Promise.all([
    sql`select id, name, phone, category, role, active from members
        where club_id = ${club.id} and family_of is null order by name`,
    sql`select account_id, kind, total, to_char(due_date, 'YYYY-MM-DD') as due_date from charges where club_id = ${club.id}`,
    sql`select account_id, sum(amount)::int as n from payments where club_id = ${club.id} and status = 'paid' group by account_id`,
  ]);
  const byAccount = new Map<string, { kind: string; total: number; due_date: string }[]>();
  for (const c of charges) {
    const list = byAccount.get(c.account_id) ?? [];
    list.push(c as unknown as { kind: string; total: number; due_date: string });
    byAccount.set(c.account_id, list);
  }
  const paidBy = new Map(paid.map((p) => [p.account_id as string, p.n as number]));
  return members.map((m) => ({
    id: m.id as string,
    name: m.name as string,
    phone: m.phone as string,
    category: m.category as string,
    active: m.active as boolean,
    status: accountStatus(byAccount.get(m.id) ?? [], paidBy.get(m.id) ?? 0, today, club.billing) as AccountStatus,
  }));
}

/** Why this member cannot book right now, or null. */
export async function bookingBlock(club: Club, member: Pick<Member, "id" | "family_of">, today: string) {
  const id = accountOf(member);
  const sql = db();
  const [lines, [p]] = await Promise.all([
    sql`select kind, total, to_char(due_date, 'YYYY-MM-DD') as due_date from charges where account_id = ${id}`,
    sql`select coalesce(sum(amount), 0)::int as n from payments where account_id = ${id} and status = 'paid'`,
  ]);
  return accountStatus(lines as unknown as { kind: string; total: number; due_date: string }[], p.n, today, club.billing)
    .blocked;
}

// ---------- guest fees ----------

/** Put each guest on a booking onto the booking member's bill. Skips guests already billed. */
export async function billGuests(tx: Sql, club: Club, today: string, bookingId: string) {
  const guests = await tx`
    select p.id, p.guest_name, p.guest_fee, b.booked_by, coalesce(m.family_of, m.id) as account_id,
           to_char(b.play_date, 'YYYY-MM-DD') as play_date, to_char(b.tee_time, 'HH24:MI') as tee_time
    from booking_players p join bookings b on b.id = p.booking_id join members m on m.id = b.booked_by
    where p.booking_id = ${bookingId} and p.guest_name is not null and coalesce(p.guest_fee, 0) > 0
      and not exists (select 1 from charges c where c.booking_player_id = p.id and c.kind = 'guest_fee')`;
  for (const g of guests) {
    await addCharge(tx, club, today, {
      accountId: g.account_id,
      memberId: g.booked_by,
      kind: "guest_fee",
      description: `Guest fee: ${g.guest_name}, ${g.play_date} ${g.tee_time}`,
      amount: rupeesToPaise(g.guest_fee),
      dueDate: g.play_date,
      bookingPlayerId: g.id,
    });
  }
}

/** Credit the guest fees of a cancelled booking, or of guests removed from it. */
export async function creditGuests(tx: Sql, club: Club, today: string, playerIds: string[], reason: string, by?: string) {
  if (!playerIds.length) return;
  const rows = await tx`
    select id from charges where club_id = ${club.id} and kind = 'guest_fee' and booking_player_id in ${tx(playerIds)}`;
  for (const r of rows) await creditCharge(tx, club, today, r.id, reason, by);
}

// ---------- yearly dues and late interest ----------

/** Charge this period's dues to every active family head who has not been charged yet. */
export async function runDues(club: Club, today: string, by: string) {
  const s = club.billing;
  const heads = await db()`
    select id, name, category, to_char(joined_on, 'YYYY-MM-DD') as joined_on from members
    where club_id = ${club.id} and active and family_of is null and (role = 'member' or lower(category) <> 'staff')`;
  let count = 0;
  let missingFee = 0;
  for (const m of heads) {
    const fee = s.fees[m.category];
    if (!fee) {
      missingFee++;
      continue;
    }
    let period: string, amount: number, dueDate: string, label: string;
    if (s.duesMode === "april") {
      period = financialYear(today);
      const d = aprilDues(rupeesToPaise(fee.yearly), m.joined_on, period);
      if (m.joined_on > today || d.amount <= 0) continue;
      ({ amount, dueDate } = d);
      label = `Yearly dues ${period}${d.months < 12 ? ` (${d.months} months)` : ""}`;
    } else {
      const ann = lastAnniversary(m.joined_on, today);
      if (!ann) continue;
      period = `from ${ann}`;
      amount = rupeesToPaise(fee.yearly);
      dueDate = ann;
      label = `Yearly dues from ${ann}`;
    }
    if (amount <= 0) continue;
    const added = await db().begin(async (tx) => {
      const [exists] = await tx`select 1 from charges where account_id = ${m.id} and kind = 'dues' and period = ${period}`;
      if (exists) return false;
      await addCharge(tx, club, today, { accountId: m.id, kind: "dues", description: label, amount, period, dueDate, createdBy: by });
      return true;
    });
    if (added) count++;
  }
  return { count, missingFee };
}

/** Add this month's late interest to every account with overdue dues. Once per month. */
export async function runInterest(club: Club, today: string, by: string) {
  if (club.billing.lateInterestPct <= 0) return 0;
  const month = today.slice(0, 7);
  let count = 0;
  for (const a of await allAccounts(club, today)) {
    const amount = interestFor(a.status.overdueBase, club.billing);
    if (amount <= 0) continue;
    const added = await db().begin(async (tx) => {
      const [exists] = await tx`select 1 from charges where account_id = ${a.id} and kind = 'interest' and period = ${month}`;
      if (exists) return false;
      await addCharge(tx, club, today, {
        accountId: a.id,
        kind: "interest",
        description: `Late payment interest ${month} (${club.billing.lateInterestPct}% of overdue dues)`,
        amount,
        period: month,
        createdBy: by,
      });
      return true;
    });
    if (added) count++;
  }
  return count;
}
