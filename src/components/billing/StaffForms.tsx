"use client";

import { useActionState, useState } from "react";
import { addManualCharge, issueCreditNote, recordPayment } from "@/lib/billing-actions";
import { Message } from "../Message";

export function PaymentForm({ slug, accountId, due }: { slug: string; accountId: string; due: number }) {
  const [state, action, pending] = useActionState(recordPayment.bind(null, slug, accountId), undefined);
  return (
    <form action={action} className="card space-y-3 p-4">
      <h2 className="font-semibold">Record a payment at the desk</h2>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label" htmlFor="amount">Amount (₹)</label>
          <input id="amount" name="amount" inputMode="decimal" className="input" defaultValue={due ? due / 100 : ""} required />
        </div>
        <div>
          <label className="label" htmlFor="method">Paid by</label>
          <select id="method" name="method" className="input" defaultValue="upi">
            <option value="upi">UPI</option>
            <option value="cash">Cash</option>
            <option value="cheque">Cheque</option>
            <option value="card">Card</option>
          </select>
        </div>
        <div className="col-span-2">
          <label className="label" htmlFor="reference">Cheque or UPI reference (optional for cash)</label>
          <input id="reference" name="reference" className="input" />
        </div>
      </div>
      <Message state={state} />
      <button className="btn" disabled={pending}>{pending ? "Saving…" : "Record payment"}</button>
    </form>
  );
}

export function AddChargeForm({
  slug,
  members,
  joiningHint,
}: {
  slug: string;
  members: { id: string; name: string }[];
  joiningHint: string;
}) {
  const [memberId, setMemberId] = useState(members[0]?.id ?? "");
  const [kind, setKind] = useState("joining");
  const [state, action, pending] = useActionState(addManualCharge.bind(null, slug, memberId), undefined);
  return (
    <form action={action} className="card space-y-3 p-4">
      <h2 className="font-semibold">Add a charge</h2>
      <div className="grid grid-cols-2 gap-3">
        {members.length > 1 && (
          <div className="col-span-2">
            <label className="label" htmlFor="for">For</label>
            <select id="for" className="input" value={memberId} onChange={(e) => setMemberId(e.target.value)}>
              {members.map((m) => (
                <option key={m.id} value={m.id}>{m.name}</option>
              ))}
            </select>
          </div>
        )}
        <div>
          <label className="label" htmlFor="kind">Type</label>
          <select id="kind" name="kind" className="input" value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="joining">Joining fee</option>
            <option value="other">Other</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor="charge-amount">Amount before GST (₹)</label>
          <input id="charge-amount" name="amount" inputMode="decimal" className="input" placeholder={kind === "joining" ? "From fee list" : ""} />
        </div>
        <div className="col-span-2">
          <label className="label" htmlFor="description">Description</label>
          <input id="description" name="description" className="input" placeholder={kind === "joining" ? "Joining fee" : "e.g. Locker rent 2026-27"} />
        </div>
      </div>
      {kind === "joining" && <p className="text-xs text-neutral-500">{joiningHint}</p>}
      <Message state={state} />
      <button className="btn" disabled={pending}>{pending ? "Saving…" : "Add charge and invoice"}</button>
    </form>
  );
}

export function CreditNoteForm({ slug, chargeId }: { slug: string; chargeId: string }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(issueCreditNote.bind(null, slug, chargeId), undefined);
  if (state?.ok) return <Message state={state} />;
  if (!open)
    return (
      <button type="button" className="mt-1 text-xs text-red-700 underline" onClick={() => setOpen(true)}>
        Issue credit note
      </button>
    );
  return (
    <form action={action} className="mt-2 flex gap-2">
      <input name="reason" className="input py-1.5 text-sm" placeholder="Reason, e.g. Resigned" autoFocus required />
      <button className="btn-quiet" disabled={pending}>Issue</button>
      <Message state={state} />
    </form>
  );
}
