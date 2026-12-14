import Link from "next/link";
import { requirePermission } from "@/lib/data";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { allAccounts } from "@/lib/ledger";
import { financialYear, fyStart, formatMoney, formatMoneyShort } from "@/lib/billing";
import { pct, revenueByKind, teeSheetUse, unpaidByLine, type Use } from "@/lib/dashboard";
import { addDays, type Block } from "@/lib/rules";
import { formatDate } from "@/lib/time";

export default async function Dashboard({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const { club, member, now } = await requirePermission(slug, "reports"); // committee: view only
  const admin = member.role === "admin";
  const money = can(member, "billing");
  const sql = db();
  const today = now.date;
  const from = addDays(today, -30);
  const to = addDays(today, -1);
  const fy = financialYear(today);
  const fyFrom = fyStart(fy);
  const monthFrom = `${today.slice(0, 7)}-01`;
  const dates = Array.from({ length: 30 }, (_, i) => addDays(from, i));

  const [booked, blockRows, charges, lines, paid, accounts, lastPlayed] = await Promise.all([
    sql`select to_char(play_date, 'YYYY-MM-DD') as date, to_char(tee_time, 'HH24:MI') as time, start_tee as tee
        from bookings where club_id = ${club.id} and status <> 'cancelled' and play_date between ${from} and ${to}`,
    sql`select to_char(play_date, 'YYYY-MM-DD') as date, to_char(start_time, 'HH24:MI') as start_time,
               to_char(end_time, 'HH24:MI') as end_time, start_tee, reason
        from blocks where club_id = ${club.id} and play_date between ${from} and ${to}`,
    sql`select coalesce(o.kind, c.kind) as kind, c.amount, to_char(c.created_at at time zone ${club.timezone}, 'YYYY-MM-DD') as date
        from charges c left join charges o on o.id = c.credit_for
        where c.club_id = ${club.id} and (c.created_at at time zone ${club.timezone})::date >= ${fyFrom}`,
    sql`select c.id, c.account_id, c.kind, c.total, to_char(c.due_date, 'YYYY-MM-DD') as due_date,
               to_char(c.created_at at time zone ${club.timezone}, 'YYYY-MM-DD') as created, o.kind as credit_kind,
               to_char(o.created_at at time zone ${club.timezone}, 'YYYY-MM-DD') as credit_created
        from charges c left join charges o on o.id = c.credit_for where c.club_id = ${club.id}`,
    sql`select account_id, sum(amount)::int as n from payments where club_id = ${club.id} and status = 'paid' group by account_id`,
    allAccounts(club, today),
    sql`select m.id, m.name, m.phone, to_char(max(b.play_date), 'YYYY-MM-DD') as last
        from members m
        left join booking_players p on p.member_id = m.id
        left join bookings b on b.id = p.booking_id and b.status <> 'cancelled' and b.play_date <= ${today}
        where m.club_id = ${club.id} and m.active and (m.role = 'member' or lower(m.category) <> 'staff')
        group by m.id
        having max(b.play_date) is null or max(b.play_date) < ${addDays(today, -60)}::date
        order by max(b.play_date) desc nulls last, m.name`,
  ]);

  const blocks = new Map<string, Block[]>();
  for (const b of blockRows) blocks.set(b.date, [...(blocks.get(b.date) ?? []), b as unknown as Block]);
  const use = teeSheetUse(club.rules, dates, booked as unknown as { date: string; time: string; tee: string }[], blocks);

  const monthRevenue = revenueByKind(charges.filter((c) => c.date >= monthFrom) as unknown as { kind: string; amount: number }[]);
  const fyRevenue = revenueByKind(charges as unknown as { kind: string; amount: number }[]);
  const sumOf = (r: { amount: number }[]) => r.reduce((n, x) => n + x.amount, 0);

  // Dues (and joining fees) invoiced this financial year, and how much of them has been paid.
  const isDues = (k: string | null) => k === "dues" || k === "joining";
  type L = { id: string; account_id: string; kind: string; total: number; due_date: string; created: string; credit_kind: string | null; credit_created: string | null };
  const byAccount = new Map<string, L[]>();
  for (const l of lines as unknown as L[]) byAccount.set(l.account_id, [...(byAccount.get(l.account_id) ?? []), l]);
  const paidBy = new Map(paid.map((p) => [p.account_id as string, p.n as number]));
  let invoiced = 0;
  let outstandingDues = 0;
  for (const [acc, ls] of byAccount) {
    const unpaid = unpaidByLine(ls, paidBy.get(acc) ?? 0);
    for (const l of ls) {
      if (isDues(l.kind) && l.created >= fyFrom) {
        invoiced += l.total;
        outstandingDues += unpaid.get(l.id) ?? 0;
      }
      if (l.kind === "credit_note" && isDues(l.credit_kind) && (l.credit_created ?? "") >= fyFrom) invoiced += l.total; // credit notes are negative
    }
  }
  const collected = Math.max(0, invoiced - outstandingDues);
  const owing = accounts.filter((a) => a.active && a.status.balance > 0);
  const outstanding = owing.reduce((n, a) => n + a.status.balance, 0);
  const stopped = lastPlayed.filter((m) => m.last);
  const never = lastPlayed.filter((m) => !m.last);

  return (
    <div className="space-y-8">
      <div>
        <Link href={`/${slug}${admin ? "/admin" : "/manage"}`} className="inline-flex min-h-11 items-center text-sm text-muted">
          ← {admin ? "Club settings" : "Club at a glance"}
        </Link>
        <h1 className="mt-2">Committee dashboard</h1>
        <p className="text-sm text-neutral-600">As of {formatDate(today, "long")}. Money is before GST unless marked.</p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Tee sheet used, last 30 days" value={`${pct(use.total.booked, use.total.available)}%`} sub={`${use.total.booked} of ${use.total.available} tee times`} />
        <Stat label={`Charged this month`} value={formatMoney(sumOf(monthRevenue))} sub={`${formatMoney(sumOf(fyRevenue))} this year (${fy})`} />
        <Stat label={`Dues paid, ${fy}`} value={`${pct(collected, invoiced)}%`} sub={`${formatMoney(collected)} of ${formatMoney(invoiced)} incl. GST`} />
        <Stat label="Owed to the club" value={formatMoneyShort(outstanding)} sub={`${owing.length} ${owing.length === 1 ? "account" : "accounts"}, incl. GST`} />
      </div>

      <div className="grid gap-8 lg:grid-cols-2">
        <section>
          <h2 className="font-semibold">Tee sheet use by day (last 30 days)</h2>
          <Bars rows={use.byWeekday} />
        </section>
        <section>
          <h2 className="font-semibold">Tee sheet use by hour</h2>
          <Bars rows={use.byHour} />
        </section>
        <section>
          <h2 className="font-semibold">Charges by kind</h2>
          <MoneyBars title="This month" rows={monthRevenue} />
          <MoneyBars title={`This financial year (${fy})`} rows={fyRevenue} />
        </section>
        <section>
          <h2 className="font-semibold">Members who have stopped playing</h2>
          <p className="text-sm text-neutral-500">No booking in the last 60 days.</p>
          <ul className="card mt-2 max-h-96 divide-y divide-neutral-100 overflow-y-auto text-sm">
            {stopped.map((m) => (
              <li key={m.id} className="flex justify-between gap-2 p-3">
                {money ? (
                  <Link href={`/${slug}/billing/${m.id}`} className="font-medium">{m.name}</Link>
                ) : (
                  <span className="font-medium">{m.name}</span>
                )}
                <span className="text-neutral-500">last played {formatDate(m.last)}</span>
              </li>
            ))}
            {never.length > 0 && (
              <li className="p-3 text-neutral-600">
                Never booked in TeeSlot ({never.length}): {never.map((m) => m.name).join(", ")}
              </li>
            )}
            {!lastPlayed.length && <li className="p-3 text-neutral-500">Everyone has played recently.</li>}
          </ul>
        </section>
      </div>
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="card p-4">
      <div className="text-xs text-neutral-500">{label}</div>
      <div className="text-2xl font-semibold">{value}</div>
      <div className="text-xs text-neutral-500">{sub}</div>
    </div>
  );
}

function Bars({ rows }: { rows: Use[] }) {
  return (
    <ul className="card mt-2 space-y-1.5 p-3 text-sm">
      {rows.map((r) => (
        <li key={r.label} className="grid grid-cols-[3.5rem_1fr_5.5rem] items-center gap-2">
          <span className="text-neutral-600">{r.label}</span>
          <span className="h-4 overflow-hidden rounded bg-neutral-100">
            <span className="block h-full rounded bg-brand" style={{ width: `${pct(r.booked, r.available)}%` }} />
          </span>
          <span className="text-right tabular-nums text-neutral-600">
            {pct(r.booked, r.available)}% <span className="text-xs text-neutral-400">({r.booked}/{r.available})</span>
          </span>
        </li>
      ))}
      {!rows.length && <li className="text-neutral-500">No tee times.</li>}
    </ul>
  );
}

function MoneyBars({ title, rows }: { title: string; rows: { kind: string; label: string; amount: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.amount));
  return (
    <div className="card mt-2 p-3 text-sm">
      <div className="mb-2 text-xs font-medium text-neutral-500">{title}</div>
      <ul className="space-y-1.5">
        {rows.map((r) => (
          <li key={r.kind} className="grid grid-cols-[7.5rem_1fr_6rem] items-center gap-2">
            <span className="truncate text-neutral-600">{r.label}</span>
            <span className="h-4 overflow-hidden rounded bg-neutral-100">
              <span className="block h-full rounded bg-brand" style={{ width: `${Math.max(0, (r.amount / max) * 100)}%` }} />
            </span>
            <span className="text-right tabular-nums">{formatMoney(r.amount)}</span>
          </li>
        ))}
        {!rows.length && <li className="text-neutral-500">Nothing charged yet.</li>}
      </ul>
    </div>
  );
}
