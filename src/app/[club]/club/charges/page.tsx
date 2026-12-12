import Link from "next/link";
import { db } from "@/lib/db";
import { clubMembers, requirePermission } from "@/lib/data";
import { addSlip, removeItem, saveItem, voidSlip } from "@/lib/extras-actions";
import { addDays } from "@/lib/extras";
import { formatMoney } from "@/lib/billing";
import { formatDate } from "@/lib/time";
import { ActionButton, ActionForm, SlipForm } from "@/components/extras/forms";

/** Clubhouse charge slips: food, drinks and pro shop items put on a member's bill. */
export default async function Charges({
  params,
  searchParams,
}: {
  params: Promise<{ club: string }>;
  searchParams: Promise<{ date?: string }>;
}) {
  const slug = (await params).club;
  const sp = await searchParams;
  const { club, now } = await requirePermission(slug, "charges");
  const date = /^\d{4}-\d{2}-\d{2}$/.test(sp.date ?? "") ? sp.date! : now.date;
  const [members, items, slips] = await Promise.all([
    clubMembers(club.id),
    db()`select id, name, section, price from charge_items where club_id = ${club.id} and active order by section, name`,
    db()`
      select s.id, s.item, s.quantity, s.unit_price, s.amount, m.name as member, c.doc_no, c.total, b.name as by,
             to_char(s.created_at at time zone ${club.timezone}, 'HH24:MI') as at,
             exists (select 1 from charges x where x.credit_for = s.charge_id) as cancelled
      from charge_slips s join members m on m.id = s.member_id left join charges c on c.id = s.charge_id
      left join members b on b.id = s.created_by
      where s.club_id = ${club.id} and s.slip_date = ${date}
      order by s.created_at desc`,
  ]);
  const live = slips.filter((s) => !s.cancelled);
  const total = live.reduce((n, s) => n + (s.total as number), 0);
  const list = items as unknown as { id: string; name: string; section: string; price: number }[];

  return (
    <div className="grid gap-8 lg:grid-cols-[24rem_1fr]">
      <section className="space-y-6">
        <div>
          <Link href={`/${slug}/manage`} className="inline-flex min-h-11 items-center text-sm text-muted">← Manage</Link>
          <h1 className="mt-2">Clubhouse charges</h1>
        </div>
        <SlipForm
          action={addSlip.bind(null, slug)}
          members={members.map((m) => ({ id: m.id, name: m.name, phone: m.phone }))}
          items={list}
        />
        <details className="card p-4">
          <summary className="cursor-pointer font-semibold">Saved items and prices</summary>
          <ul className="mt-2 divide-y divide-neutral-100 text-sm">
            {list.map((i) => (
              <li key={i.id} className="flex items-center justify-between py-1.5">
                <span>
                  {i.name} <span className="text-neutral-500">· {i.section} · {formatMoney(i.price)}</span>
                </span>
                <ActionButton action={removeItem.bind(null, slug, i.id)} label="Remove" className="text-xs text-red-700 underline" />
              </li>
            ))}
          </ul>
          <ActionForm action={saveItem.bind(null, slug)} submit="Save item" reset quiet className="mt-3 space-y-2">
            <div className="grid grid-cols-[1fr_6rem] gap-2">
              <input name="name" aria-label="Item name" placeholder="Item, e.g. Lime soda" className="input" required />
              <input name="price" aria-label="Item price" placeholder="₹" inputMode="decimal" className="input" required />
            </div>
            <select name="section" aria-label="Section" className="input">
              <option>Food</option>
              <option>Drinks</option>
              <option>Pro shop</option>
            </select>
            <p className="text-xs text-neutral-500">Prices before GST. Saving an existing name updates its price.</p>
          </ActionForm>
        </details>
      </section>
      <section>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Slips · {formatDate(date, "long")}</h2>
          <div className="flex gap-2 text-sm">
            <Link className="btn-quiet" href={`?date=${addDays(date, -1)}`}>← Previous day</Link>
            {date !== now.date && <Link className="btn-quiet" href="?">Today</Link>}
            {date < now.date && <Link className="btn-quiet" href={`?date=${addDays(date, 1)}`}>Next day →</Link>}
          </div>
        </div>
        <p className="mt-1 text-sm text-neutral-600">
          {live.length} {live.length === 1 ? "slip" : "slips"}, {formatMoney(total)} including GST.
        </p>
        <div className="card mt-3 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-neutral-200 text-left text-neutral-500">
                <th className="p-2">Time</th>
                <th className="p-2">Member</th>
                <th className="p-2">Item</th>
                <th className="p-2 text-right">Total</th>
                <th className="p-2">Invoice</th>
                <th className="p-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {slips.map((s) => (
                <tr key={s.id} className={s.cancelled ? "text-neutral-400 line-through" : ""}>
                  <td className="p-2">{s.at}</td>
                  <td className="p-2">{s.member}</td>
                  <td className="p-2">
                    {s.item}
                    {s.quantity > 1 ? ` × ${s.quantity}` : ""}
                  </td>
                  <td className="p-2 text-right">{formatMoney(s.total)}</td>
                  <td className="p-2 text-xs text-neutral-500">{s.doc_no}</td>
                  <td className="p-2 text-right">
                    {!s.cancelled && (
                      <ActionButton action={voidSlip.bind(null, slug, s.id)} label="Cancel" confirm={`Cancel ${s.item} for ${s.member}? A credit note is issued.`} className="text-xs text-red-700 underline" />
                    )}
                  </td>
                </tr>
              ))}
              {!slips.length && (
                <tr>
                  <td colSpan={6} className="p-3 text-neutral-500">No slips on this day.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
