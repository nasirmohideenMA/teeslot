import { db } from "@/lib/db";
import { clubMembers, requirePermission } from "@/lib/data";
import { addSlip, removeItem, saveItem, voidSlip } from "@/lib/extras-actions";
import { addDays } from "@/lib/extras";
import { formatMoney } from "@/lib/billing";
import { formatDate, isDay } from "@/lib/time";
import { ActionButton, ActionForm, SlipForm } from "@/components/extras/forms";
import DayNav from "@/components/booking/DayNav";
import { PageHead } from "@/components/ui/Rows";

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
  const date = isDay(sp.date ?? "") ? sp.date! : now.date;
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
      <section className="space-y-5">
        <PageHead back={{ href: `/${slug}/manage`, label: "Manage" }} title="Clubhouse charges" />
        <SlipForm
          action={addSlip.bind(null, slug)}
          members={members.map((m) => ({ id: m.id, name: m.name, phone: m.phone }))}
          items={list}
        />
        <details className="fold card px-4 pb-1">
          <summary>Saved items and prices</summary>
          <ul className="divide-y divide-line text-sm">
            {list.map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-2 py-1">
                <span>
                  {i.name} <span className="text-muted">· {i.section} · {formatMoney(i.price)}</span>
                </span>
                <ActionButton action={removeItem.bind(null, slug, i.id)} label="Remove" className="btn-ghost btn-sm text-red-700 hover:bg-red-50" />
              </li>
            ))}
          </ul>
          <ActionForm action={saveItem.bind(null, slug)} submit="Save item" reset quiet className="mt-3 mb-3 space-y-2">
            <div className="grid grid-cols-[1fr_6rem] gap-2">
              <input name="name" aria-label="Item name" placeholder="Item, e.g. Lime soda" className="input" required />
              <input name="price" aria-label="Item price" placeholder="₹" inputMode="decimal" className="input" required />
            </div>
            <select name="section" aria-label="Section" className="input">
              <option>Food</option>
              <option>Drinks</option>
              <option>Pro shop</option>
            </select>
            <p className="text-xs text-muted">Prices before GST. Saving an existing name updates its price.</p>
          </ActionForm>
        </details>
      </section>
      <section className="lg:pt-12">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-muted">Slips{date === now.date ? " · Today" : ""}</p>
            <h2 className="mt-0.5 text-lg font-semibold">{formatDate(date, "long")}</h2>
          </div>
          <DayNav
            date={date}
            today={now.date}
            prev={`?date=${addDays(date, -1)}`}
            next={date < now.date ? `?date=${addDays(date, 1)}` : undefined}
            todayHref="?"
            base="?date="
          />
        </div>
        <div className="card mt-4 grid grid-cols-2 divide-x divide-line">
          <div className="stat"><b>{live.length}</b><span>{live.length === 1 ? "Slip" : "Slips"}</span></div>
          <div className="stat"><b>{formatMoney(total)}</b><span>Including GST</span></div>
        </div>
        {slips.length === 0 ? (
          <p className="empty mt-3">No slips on this day.</p>
        ) : (
          <ul className="list mt-3">
            {slips.map((s) => (
              <li key={s.id} className={`row text-sm ${s.cancelled ? "text-faint" : ""}`}>
                <span className="num w-11 shrink-0 text-xs font-semibold text-muted">{s.at}</span>
                <div className="min-w-0 flex-1">
                  <div className={`truncate font-medium ${s.cancelled ? "line-through" : ""}`}>{s.member}</div>
                  <div className="truncate text-muted">
                    {s.item}
                    {s.quantity > 1 ? ` × ${s.quantity}` : ""}
                    {s.cancelled ? " · cancelled" : ""}
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <div className={`num font-semibold ${s.cancelled ? "line-through" : ""}`}>{formatMoney(s.total)}</div>
                  <div className="num text-xs text-faint">{s.doc_no}</div>
                </div>
                {!s.cancelled && (
                  <ActionButton
                    action={voidSlip.bind(null, slug, s.id)}
                    label="Cancel"
                    confirm={`Cancel ${s.item} for ${s.member}? A credit note is issued.`}
                    className="btn-ghost btn-sm -mr-2 text-red-700 hover:bg-red-50"
                  />
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
