import Link from "next/link";
import { redirect } from "next/navigation";
import { requireMember } from "@/lib/data";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { visitorFees } from "@/lib/extras-data";
import { addVisitor, markFeePaid, setVisitorActive, settleFee } from "@/lib/extras-actions";
import { formatMoney } from "@/lib/billing";
import { formatDate } from "@/lib/time";
import { ActionButton, ActionForm } from "@/components/extras/forms";

/** Desk: non-member logins, and their lesson and academy fees paid at the desk. */
export default async function Visitors({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const { club, member } = await requireMember(slug);
  if (!can(member, "academy") && !can(member, "billing")) redirect(`/${slug}`);
  const [open, people] = await Promise.all([
    visitorFees(club.id, undefined, ["due", "refund"]),
    db()`select v.id, v.name, v.phone, v.active, exists (select 1 from coaches c where c.visitor_id = v.id) as coach
         from visitors v where v.club_id = ${club.id} order by v.active desc, v.name`,
  ]);
  const due = open.filter((f) => f.status === "due");
  const refunds = open.filter((f) => f.status === "refund");

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_22rem]">
      <section>
        <Link href={`/${slug}/club`} className="text-sm text-neutral-600">← Club</Link>
        <h1 className="mt-2 text-xl font-semibold">Non-member fees to collect</h1>
        <p className="mt-1 text-sm text-neutral-600">Lessons and academy fees for non-members, paid at the desk. Total {formatMoney(due.reduce((n, f) => n + f.total, 0))}.</p>
        <ul className="card mt-3 divide-y divide-neutral-100">
          {due.map((f) => (
            <li key={f.id} className="flex flex-wrap items-center justify-between gap-3 p-3 text-sm">
              <div className="min-w-0 flex-1">
                <div className="font-medium">{f.visitor_name} · {f.visitor_phone}</div>
                <div className="text-neutral-600">{f.description}</div>
                <div className="text-xs text-neutral-500">{formatDate(f.created_at)}</div>
              </div>
              <span className="font-semibold">{formatMoney(f.total)}</span>
              <ActionForm action={markFeePaid.bind(null, slug, f.id)} submit="Mark paid" quiet toast className="flex items-center gap-2">
                <select name="method" aria-label="Paid by" className="input w-24 py-1.5" defaultValue="upi">
                  <option value="upi">UPI</option>
                  <option value="cash">Cash</option>
                  <option value="card">Card</option>
                  <option value="cheque">Cheque</option>
                </select>
              </ActionForm>
              <ActionButton action={settleFee.bind(null, slug, f.id, "void")} label="Cancel fee" confirm="Cancel this fee? The non-member will not have to pay it." className="text-xs text-red-700 underline" />
            </li>
          ))}
          {!due.length && <li className="p-3 text-sm text-neutral-500">Nothing to collect.</li>}
        </ul>
        {refunds.length > 0 && (
          <>
            <h2 className="mt-6 font-semibold">Refunds to give</h2>
            <ul className="card mt-2 divide-y divide-neutral-100">
              {refunds.map((f) => (
                <li key={f.id} className="flex flex-wrap items-center justify-between gap-3 p-3 text-sm">
                  <span>{f.visitor_name} · {f.description}</span>
                  <span className="font-semibold">{formatMoney(f.total)}</span>
                  <ActionButton action={settleFee.bind(null, slug, f.id, "refunded")} label="Refunded" />
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
      <section>
        <h2 className="text-lg font-semibold lg:mt-8">Non-member logins</h2>
        <p className="mt-1 text-sm text-neutral-600">
          Parents of juniors and lesson clients. They can also sign up themselves from the sign-in page. They can book lessons and the academy, but not tee times.
        </p>
        <ActionForm action={addVisitor.bind(null, slug)} submit="Add" reset className="card mt-3 space-y-3 p-4">
          <div>
            <label className="label" htmlFor="v-name">Name</label>
            <input id="v-name" name="name" className="input" required />
          </div>
          <div>
            <label className="label" htmlFor="v-phone">Mobile</label>
            <input id="v-phone" name="phone" inputMode="tel" className="input" required />
          </div>
        </ActionForm>
        <ul className="card mt-3 max-h-[28rem] divide-y divide-neutral-100 overflow-y-auto">
          {people.map((p) => (
            <li key={p.id} className={`flex items-center justify-between gap-2 p-3 text-sm ${p.active ? "" : "text-neutral-400"}`}>
              <span>
                {p.name} · {p.phone}
                {p.coach ? " · coach" : ""}
              </span>
              <ActionButton action={setVisitorActive.bind(null, slug, p.id, !p.active)} label={p.active ? "Turn off" : "Turn on"} />
            </li>
          ))}
          {!people.length && <li className="p-3 text-sm text-neutral-500">None yet.</li>}
        </ul>
      </section>
    </div>
  );
}
