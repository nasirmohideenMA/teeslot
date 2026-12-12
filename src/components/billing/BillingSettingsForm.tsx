"use client";

import { useActionState } from "react";
import Fold from "@/components/ui/Fold";
import { saveBilling } from "@/lib/billing-actions";
import { feesToText, type BillingSettings } from "@/lib/billing";
import { Message } from "../Message";

export default function BillingSettingsForm({ slug, b, categories }: { slug: string; b: BillingSettings; categories: string[] }) {
  const [state, action, pending] = useActionState(saveBilling.bind(null, slug), undefined);
  const fees = feesToText(b.fees) || categories.map((c) => `${c}: 0, 0`).join("\n");
  return (
    <form action={action} className="space-y-3">
      <Fold title="Invoices" open grid>
        <F label="Name on invoices" name="legalName" v={b.legalName} wide />
        <div className="sm:col-span-2">
          <label className="label" htmlFor="address">Address on invoices</label>
          <textarea id="address" name="address" rows={2} className="input" defaultValue={b.address} />
        </div>
        <F label="GSTIN" name="gstin" v={b.gstin} />
        <F label="GST rate (%)" name="gstRate" v={b.gstRate} type="number" />
        <F label="SAC code" name="sacCode" v={b.sacCode} />
      </Fold>

      <Fold title="Fees and dues (₹, before GST)" grid>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="fees">Joining fee and yearly dues by category</label>
          <textarea id="fees" name="fees" rows={4} className="input font-mono text-sm" defaultValue={fees} />
          <p className="mt-1 text-xs text-neutral-500">One per line, e.g. &quot;Life Member: 0, 12000&quot;</p>
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="duesMode">Yearly dues are invoiced</label>
          <select id="duesMode" name="duesMode" className="input" defaultValue={b.duesMode}>
            <option value="april">On 1 April for everyone</option>
            <option value="anniversary">On each member&apos;s joining date</option>
          </select>
        </div>
      </Fold>

      <Fold title="Overdue and payments" grid>
        <F label="Days to pay before booking is blocked" name="graceDays" v={b.graceDays} type="number" />
        <F label="Late interest (% per month, 0 = none)" name="lateInterestPct" v={b.lateInterestPct} type="number" />
        <F label="Block booking above unpaid guest fees of (₹, 0 = no limit)" name="balanceCap" v={b.balanceCap} type="number" wide />
        <F label="Online payment convenience fee (%)" name="convenienceFeePct" v={b.convenienceFeePct} type="number" wide />
      </Fold>

      <Message state={state} />
      <button className="btn w-full sm:w-auto" disabled={pending}>{pending ? "Saving…" : "Save billing settings"}</button>
    </form>
  );
}

function F({ label, name, v, type = "text", wide }: { label: string; name: string; v: string | number; type?: string; wide?: boolean }) {
  return (
    <div className={wide ? "sm:col-span-2" : ""}>
      <label className="label" htmlFor={name}>{label}</label>
      <input id={name} name={name} type={type} step={type === "number" ? "any" : undefined} min={type === "number" ? 0 : undefined} defaultValue={v} className="input" />
    </div>
  );
}
