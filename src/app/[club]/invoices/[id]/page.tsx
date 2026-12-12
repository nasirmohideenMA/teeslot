import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireMember } from "@/lib/data";
import { can } from "@/lib/permissions";
import { accountOf } from "@/lib/ledger";
import { formatMoney } from "@/lib/billing";
import PrintButton from "@/components/billing/PrintButton";

export default async function InvoicePage({ params }: { params: Promise<{ club: string; id: string }> }) {
  const { club: slug, id } = await params;
  const { club, member } = await requireMember(slug);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [c] = await db()`
    select c.*, to_char(c.created_at at time zone ${club.timezone}, 'DD Mon YYYY') as date,
           a.name as account_name, a.phone as account_phone, m.name as member_name, o.doc_no as original_no
    from charges c join members a on a.id = c.account_id left join members m on m.id = c.member_id
    left join charges o on o.id = c.credit_for
    where c.id = ${id} and c.club_id = ${club.id}`;
  if (!c || (!can(member, "billing") && accountOf(member) !== c.account_id)) notFound();

  const b = club.billing;
  const credit = c.kind === "credit_note";
  const taxed = c.gst !== 0;
  const title = credit ? "Credit note" : taxed && b.gstin ? "Tax invoice" : "Invoice";
  const sign = (n: number) => (n < 0 ? `− ${formatMoney(-n)}` : formatMoney(n));
  const half = (n: number) => Math.round(n / 2);

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-3 flex justify-end print:hidden">
        <PrintButton />
      </div>
      <article className="card space-y-5 p-6 text-sm print:border-0">
        <header className="flex flex-wrap justify-between gap-4">
          <div>
            <div className="text-lg font-semibold">{b.legalName || club.name}</div>
            {b.address && <div className="whitespace-pre-line text-neutral-600">{b.address}</div>}
            {b.gstin && <div className="text-neutral-600">GSTIN {b.gstin}</div>}
          </div>
          <div className="text-right">
            <div className="text-lg font-semibold">{title}</div>
            <div>No. {c.doc_no}</div>
            <div>Date {c.date}</div>
            {credit && c.original_no && <div>Against invoice {c.original_no}</div>}
          </div>
        </header>
        <div>
          <div className="text-neutral-500">Billed to</div>
          <div className="font-medium">{c.account_name}</div>
          <div>{c.account_phone}</div>
          {c.member_name && c.member_name !== c.account_name && <div className="text-neutral-600">For {c.member_name}</div>}
        </div>
        <table className="w-full">
          <thead>
            <tr className="border-b border-neutral-200 text-left text-neutral-500">
              <th className="py-2 font-medium">Description</th>
              <th className="py-2 font-medium">SAC</th>
              <th className="py-2 text-right font-medium">Amount</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-neutral-100">
              <td className="py-2">{c.description}</td>
              <td className="py-2">{b.sacCode}</td>
              <td className="py-2 text-right">{sign(c.amount)}</td>
            </tr>
            {taxed && (
              <>
                <tr>
                  <td className="py-1 text-neutral-600" colSpan={2}>CGST {Number(c.gst_rate) / 2}%</td>
                  <td className="py-1 text-right">{sign(half(c.gst))}</td>
                </tr>
                <tr>
                  <td className="py-1 text-neutral-600" colSpan={2}>SGST {Number(c.gst_rate) / 2}%</td>
                  <td className="py-1 text-right">{sign(c.gst - half(c.gst))}</td>
                </tr>
              </>
            )}
            <tr className="border-t border-neutral-200 font-semibold">
              <td className="py-2" colSpan={2}>Total</td>
              <td className="py-2 text-right">{sign(c.total)}</td>
            </tr>
          </tbody>
        </table>
        <footer className="text-xs text-neutral-500">Computer-generated {title.toLowerCase()} from TeeSlot. No signature needed.</footer>
      </article>
    </div>
  );
}
