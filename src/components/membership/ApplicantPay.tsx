"use client";

import { useState, useTransition } from "react";
import { confirmApplicantPayment, startApplicantPayment } from "@/lib/membership-actions";
import type { FormState } from "@/lib/actions";
import { Message } from "../Message";

type Rzp = { open: () => void };

/** Joining fee paid online by a new member who has not signed in yet (only shown when Razorpay is set up). */
export default function ApplicantPay({ slug, token, due }: { slug: string; token: string; due: number }) {
  const [state, setState] = useState<FormState>();
  const [busy, start] = useTransition();
  const pay = () =>
    start(async () => {
      const res = await startApplicantPayment(slug, token);
      if (res.error || !res.order) return setState({ error: res.error });
      const w = window as unknown as { Razorpay?: new (o: Record<string, unknown>) => Rzp };
      if (!w.Razorpay)
        await new Promise<void>((ok, fail) => {
          const s = document.createElement("script");
          s.src = "https://checkout.razorpay.com/v1/checkout.js";
          s.onload = () => ok();
          s.onerror = () => fail(new Error("Could not load the payment page."));
          document.body.appendChild(s);
        }).catch((e: Error) => setState({ error: e.message }));
      if (!w.Razorpay) return;
      const o = res.order;
      new w.Razorpay({
        key: o.keyId,
        order_id: o.orderId,
        amount: o.amount + o.fee,
        currency: "INR",
        name: o.club,
        description: "Joining fee",
        prefill: { name: o.name, contact: o.phone },
        handler: async (r: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) =>
          setState(await confirmApplicantPayment(slug, token, r)),
      }).open();
    });
  if (state?.ok) return <Message state={state} />;
  return (
    <div className="space-y-2">
      <button className="btn w-full" disabled={busy} onClick={pay}>
        {busy ? "Opening…" : `Pay ₹${(due / 100).toLocaleString("en-IN")} online`}
      </button>
      <Message state={state} />
    </div>
  );
}
