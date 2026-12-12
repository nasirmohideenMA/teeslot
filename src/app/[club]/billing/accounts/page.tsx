import Link from "next/link";
import { requirePermission } from "@/lib/data";
import { accountsSettings } from "@/lib/accounts-data";
import { financialYear, fyStart } from "@/lib/billing";
import { LedgerForm } from "@/components/accounts/AccountsForms";

export default async function AccountsPage({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const { club, member, now } = await requirePermission(slug, "billing");
  const s = await accountsSettings(club.id);
  const monthStart = `${now.date.slice(0, 7)}-01`;
  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <section>
        <Link href={`/${slug}/billing`} className="text-sm text-neutral-600">← Billing</Link>
        <h1 className="mt-2 text-xl font-semibold">Accounts</h1>
        <p className="text-sm text-neutral-600">Send invoices, credit notes and payments to your accountant for Tally.</p>
        <form action={`/${slug}/billing/tally`} method="get" className="card mt-4 grid grid-cols-2 gap-3 p-4">
          <h2 className="col-span-2 font-semibold">Export for Tally</h2>
          <div>
            <label className="label" htmlFor="from">From</label>
            <input id="from" name="from" type="date" className="input" defaultValue={monthStart} required />
          </div>
          <div>
            <label className="label" htmlFor="to">To</label>
            <input id="to" name="to" type="date" className="input" defaultValue={now.date} required />
          </div>
          <fieldset className="col-span-2 space-y-1 text-sm">
            <label className="flex items-center gap-2">
              <input type="radio" name="format" value="xml" defaultChecked className="size-5" /> Tally XML (Gateway of Tally › Import › Vouchers)
            </label>
            <label className="flex items-center gap-2">
              <input type="radio" name="format" value="csv" className="size-5" /> CSV (for Excel)
            </label>
          </fieldset>
          <div className="col-span-2 flex flex-wrap items-center gap-3">
            <button className="btn">Download</button>
            <span className="text-xs text-neutral-500">
              Invoices go in as Sales vouchers, credit notes as Credit Note vouchers and payments as Receipts. GST is split
              half CGST, half SGST. Financial year {financialYear(now.date)} started {fyStart(financialYear(now.date))}.
            </span>
          </div>
        </form>
        <div className="card mt-4 flex flex-wrap items-center justify-between gap-3 p-4">
          <div>
            <h2 className="font-semibold">UPI Autopay</h2>
            <p className="text-sm text-neutral-600">Members who pay dues automatically.</p>
          </div>
          <Link href={`/${slug}/billing/autopay`} className="btn-quiet">See mandates</Link>
        </div>
      </section>
      <section>
        <h2 className="font-semibold">Ledger names in Tally</h2>
        <p className="text-sm text-neutral-600">Use the exact names from your Tally company.</p>
        <div className="mt-3">
          {member.role === "admin" ? <LedgerForm slug={slug} s={s} /> : <p className="card p-4 text-sm text-neutral-600">The secretary sets the ledger names.</p>}
        </div>
      </section>
    </div>
  );
}
