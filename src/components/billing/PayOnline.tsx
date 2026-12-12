"use client";

import { useState, useTransition } from "react";
import { confirmOnlinePayment, startOnlinePayment } from "@/lib/billing-actions";
import type { FormState } from "@/lib/actions";
import { Message } from "../Message";

type Rzp = { open: () => void };
declare global {
  interface Window {
    Razorpay?: new (o: Record<string, unknown>) => Rzp;
  }
}

function loadCheckout(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((ok, fail) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => ok();
    s.onerror = () => fail(new Error("Could not load the payment page."));
    document.body.appendChild(s);
  });
}

export default function PayOnline({ slug, due, feePct }: { slug: string; due: number; feePct: number }) {
  const [amount, setAmount] = useState(String(due / 100));
  const [state, setState] = useState<FormState>();
  const [busy, start] = useTransition();
  const rupees = Number(amount) || 0;
  const fee = Math.round(rupees * feePct) / 100;

  const pay = () =>
    start(async () => {
      setState(undefined);
      const res = await startOnlinePayment(slug, rupees);
      if (res.error || !res.order) return setState({ error: res.error });
      try {
        await loadCheckout();
      } catch (e) {
        return setState({ error: (e as Error).message });
      }
      const o = res.order;
      new window.Razorpay!({
        key: o.keyId,
        order_id: o.orderId,
        amount: o.amount + o.fee,
        currency: "INR",
        name: o.club,
        description: "Club account payment",
        prefill: { name: o.name, contact: o.phone },
        handler: async (r: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) =>
          setState(await confirmOnlinePayment(slug, r)),
      }).open();
    });

  if (state?.ok) return <Message state={state} />;
  return (
    <div className="card mt-3 space-y-2 p-4">
      <label className="label" htmlFor="pay-amount">Pay online (UPI or card)</label>
      <div className="flex gap-2">
        <input id="pay-amount" className="input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
        <button className="btn whitespace-nowrap" disabled={busy || rupees <= 0} onClick={pay}>
          {busy ? "Opening…" : "Pay"}
        </button>
      </div>
      {feePct > 0 && (
        <p className="text-xs text-neutral-500">
          A {feePct}% convenience fee (₹{fee.toLocaleString("en-IN")}) is added by the payment gateway.
        </p>
      )}
      <Message state={state} />
    </div>
  );
}
