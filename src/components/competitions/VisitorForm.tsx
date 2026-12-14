"use client";

import { startTransition, useActionState, useState, useTransition } from "react";
import { confirmVisitorPayment, registerVisitor, startVisitorPayment } from "@/lib/tournament-actions";
import type { FormState } from "@/lib/actions";
import { Message } from "../Message";

type Rzp = { open: () => void };

function loadCheckout(): Promise<void> {
  const w = window as unknown as { Razorpay?: unknown };
  if (w.Razorpay) return Promise.resolve();
  return new Promise((ok, fail) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => ok();
    s.onerror = () => fail(new Error("Could not load the payment page."));
    document.body.appendChild(s);
  });
}

/** Non-member entry through the public link: details, then pay online or at the desk. */
export default function VisitorForm({ slug, compId, fee, online, full = false }: { slug: string; compId: string; fee: number; online: boolean; full?: boolean }) {
  const [state, action, pending] = useActionState(registerVisitor.bind(null, slug, compId), undefined);
  const [paid, setPaid] = useState<FormState>();
  const [busy, start] = useTransition();

  if (state?.entryId) {
    const pay = () =>
      start(async () => {
        const res = await startVisitorPayment(slug, state.entryId!);
        if (res.error || !res.order) return setPaid({ error: res.error });
        try {
          await loadCheckout();
        } catch (e) {
          return setPaid({ error: (e as Error).message });
        }
        const o = res.order;
        const R = (window as unknown as { Razorpay: new (x: Record<string, unknown>) => Rzp }).Razorpay;
        new R({
          key: o.keyId,
          order_id: o.orderId,
          amount: o.amount,
          currency: "INR",
          name: o.club,
          description: o.comp,
          prefill: { name: o.name, contact: o.phone },
          handler: async (r: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) =>
            setPaid(await confirmVisitorPayment(slug, state.entryId!, r)),
        }).open();
      });
    return (
      <div className="card space-y-3 p-4">
        <p className="text-lg font-semibold text-green-800">{state.ok}</p>
        {state.waitlist ? (
          <p className="text-sm text-neutral-600">We will message you on WhatsApp if a place opens. Pay only once you are in.</p>
        ) : fee > 0 ? (
          paid?.ok ? (
            <Message state={paid} />
          ) : online ? (
            <>
              <button className="btn w-full" onClick={pay} disabled={busy}>{busy ? "Opening…" : `Pay ₹${(fee / 100).toLocaleString("en-IN")} now`}</button>
              <p className="text-sm text-neutral-600">Or pay at the desk on the day.</p>
              <Message state={paid} />
            </>
          ) : (
            <p className="text-sm">
              Entry fee <strong>₹{(fee / 100).toLocaleString("en-IN")}</strong>: please pay at the desk on the day.
            </p>
          )
        ) : null}
        <p className="text-sm text-neutral-600">The club will check your handicap and send your tee time on WhatsApp when the draw is out.</p>
      </div>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
      className="card space-y-3 p-4"
    >
      <div>
        <label className="label" htmlFor="name">Your name</label>
        <input id="name" name="name" className="input" required autoComplete="name" />
      </div>
      <div>
        <label className="label" htmlFor="phone">Mobile number (WhatsApp)</label>
        <input id="phone" name="phone" className="input" inputMode="tel" required autoComplete="tel" />
      </div>
      <div>
        <label className="label" htmlFor="home_club">Home club</label>
        <input id="home_club" name="home_club" className="input" />
      </div>
      <div>
        <label className="label" htmlFor="index">Handicap index</label>
        <input id="index" name="index" className="input" inputMode="decimal" placeholder="e.g. 14.2" required />
        <p className="mt-1 text-xs text-neutral-500">The club checks it before the day.</p>
      </div>
      <Message state={state} />
      <button className="btn w-full" disabled={pending}>{pending ? "Sending…" : full ? "Join the waiting list" : "Enter"}</button>
    </form>
  );
}
