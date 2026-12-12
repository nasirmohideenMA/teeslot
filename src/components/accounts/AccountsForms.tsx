"use client";

import { useActionState, useState, useTransition } from "react";
import { saveAccountsSettings } from "@/lib/accounts-actions";
import { approveTestMandate, cancelMandate, runAutopayNow, setupMandate } from "@/lib/autopay-actions";
import { ledgerMapToText, type AccountsSettings } from "@/lib/tally";
import type { FormState } from "@/lib/actions";
import { Message } from "../Message";
import { useKeptForm } from "../useKeptForm";

export function LedgerForm({ slug, s }: { slug: string; s: AccountsSettings }) {
  const [state, action, pending] = useActionState(saveAccountsSettings.bind(null, slug), undefined);
  const kept = useKeptForm(state, action);
  const [mode, setMode] = useState(s.partyMode);
  return (
    <form ref={kept.ref} onSubmit={kept.onSubmit} className="card grid grid-cols-2 gap-3 p-4">
      <F label="Tally company name (optional)" name="companyName" v={s.companyName} wide />
      <div className="col-span-2">
        <label className="label" htmlFor="partyMode">Members in Tally</label>
        <select id="partyMode" name="partyMode" className="input" value={mode} onChange={(e) => setMode(e.target.value as "member" | "single")}>
          <option value="member">One ledger per member, e.g. &quot;Ravi Shetty (9845012345)&quot;</option>
          <option value="single">One ledger for all members</option>
        </select>
      </div>
      {mode === "single" ? (
        <F label="Members ledger" name="singleParty" v={s.singleParty} wide />
      ) : (
        <>
          <F label="Group for member ledgers" name="partyGroup" v={s.partyGroup} />
          <label className="flex items-end gap-2 pb-2 text-sm">
            <input type="checkbox" name="createParties" defaultChecked={s.createParties} className="size-5" /> Create member ledgers in the file
          </label>
          <input type="hidden" name="singleParty" value={s.singleParty} />
        </>
      )}
      <div className="col-span-2">
        <label className="label" htmlFor="incomeLedgers">Income ledger for each kind of charge</label>
        <textarea id="incomeLedgers" name="incomeLedgers" rows={6} className="input font-mono text-sm" defaultValue={ledgerMapToText(s.incomeLedgers)} />
        <p className="mt-1 text-xs text-neutral-500">
          One per line, &quot;kind: Ledger&quot;. Kinds: joining, dues, interest, guest_fee, green_fee, buggy, caddie, entry_fee, lesson, academy, range, clubhouse, event, other.
        </p>
      </div>
      <F label="Any other income" name="defaultIncome" v={s.defaultIncome} wide />
      <F label="CGST ledger" name="cgst" v={s.cgst} />
      <F label="SGST ledger" name="sgst" v={s.sgst} />
      <F label="Cash payments" name="cash" v={s.cash} />
      <F label="UPI, card, cheque, online" name="bank" v={s.bank} />
      <F label="Invoice voucher type" name="salesType" v={s.salesType} />
      <F label="Credit note voucher type" name="creditType" v={s.creditType} />
      <F label="Payment voucher type" name="receiptType" v={s.receiptType} />
      <div className="col-span-2 space-y-2">
        <Message state={state} />
        <button className="btn" disabled={pending}>{pending ? "Saving…" : "Save ledger names"}</button>
      </div>
    </form>
  );
}

function F({ label, name, v, wide }: { label: string; name: string; v: string; wide?: boolean }) {
  return (
    <div className={wide ? "col-span-2" : ""}>
      <label className="label" htmlFor={name}>{label}</label>
      <input id={name} name={name} defaultValue={v} className="input" />
    </div>
  );
}

export function MandateForm({ slug, suggestedMax }: { slug: string; suggestedMax: number }) {
  const [state, action, pending] = useActionState(setupMandate.bind(null, slug), undefined);
  const kept = useKeptForm(state, action);
  return (
    <form ref={kept.ref} onSubmit={kept.onSubmit} className="card space-y-4 p-4">
      <fieldset className="space-y-2">
        <legend className="label">What should be paid automatically?</legend>
        <label className="flex items-start gap-2">
          <input type="radio" name="scope" value="dues" defaultChecked className="mt-0.5 size-5" />
          <span>Yearly dues only<span className="block text-xs text-neutral-500">Paid on the day they fall due.</span></span>
        </label>
        <label className="flex items-start gap-2">
          <input type="radio" name="scope" value="dues_and_balance" className="mt-0.5 size-5" />
          <span>Yearly dues and my monthly bill<span className="block text-xs text-neutral-500">Plus guest fees, events and other charges, paid on the 1st of each month for the month before.</span></span>
        </label>
      </fieldset>
      <div>
        <label className="label" htmlFor="max">Most that can be taken at one time (₹)</label>
        <input id="max" name="max" inputMode="decimal" className="input" defaultValue={suggestedMax / 100} />
      </div>
      <div>
        <label className="label" htmlFor="upi">Your UPI ID (optional)</label>
        <input id="upi" name="upi" className="input" placeholder="name@okhdfcbank" autoComplete="off" />
      </div>
      <Message state={state} />
      <button className="btn w-full" disabled={pending}>{pending ? "Setting up…" : "Set up UPI Autopay"}</button>
    </form>
  );
}

export function MandateButton({ slug, id, kind }: { slug: string; id: string; kind: "approve" | "cancel" }) {
  const [state, setState] = useState<FormState>();
  const [busy, start] = useTransition();
  const run = () => {
    if (kind === "cancel" && !confirm("Cancel UPI Autopay? Nothing more will be collected.")) return;
    start(async () => setState(await (kind === "approve" ? approveTestMandate : cancelMandate)(slug, id)));
  };
  return (
    <div className="space-y-2">
      <button className={kind === "approve" ? "btn w-full" : "btn-quiet"} disabled={busy} onClick={run}>
        {busy ? "…" : kind === "approve" ? "Approve in UPI app (test)" : "Cancel UPI Autopay"}
      </button>
      <Message state={state} />
    </div>
  );
}

export function RunAutopay({ slug }: { slug: string }) {
  const [state, setState] = useState<FormState>();
  const [busy, start] = useTransition();
  return (
    <div className="space-y-2">
      <button className="btn" disabled={busy} onClick={() => start(async () => setState(await runAutopayNow(slug)))}>
        {busy ? "Collecting…" : "Collect what is due now"}
      </button>
      <Message state={state} />
    </div>
  );
}
