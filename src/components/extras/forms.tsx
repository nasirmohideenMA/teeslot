"use client";

import { startTransition, useActionState, useEffect, useRef, useState, useTransition } from "react";
import type { FormState } from "@/lib/actions";
import { confirmVisitorPayment, joinRequest, joinVerify, startVisitorPayment } from "@/lib/extras-actions";
import { Message } from "../Message";

type Act = (state: FormState, form: FormData) => Promise<FormState>;

/**
 * Submit through onSubmit rather than <form action>: React resets a form after an action, which would wipe
 * what the person typed when we show an error. Forms that should clear after success do it themselves.
 */
const submitWith = (run: (f: FormData) => void) => (e: React.FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
  startTransition(() => run(fd));
};

/** A form posting to a server action, with a message under it. Fields come in as children. */
export function ActionForm({
  action,
  submit,
  children,
  className = "card space-y-3 p-4",
  reset = false,
  quiet = false,
  toast = false,
}: {
  action: Act;
  submit: string;
  children?: React.ReactNode;
  className?: string;
  reset?: boolean; // clear the fields after it worked
  quiet?: boolean;
  toast?: boolean; // show the result at the bottom of the screen (for forms that disappear once they worked)
}) {
  // With toast, the result is shown straight away: the form may be gone after the page refreshes.
  const [state, run, pending] = useActionState(async (prev: FormState, form: FormData) => {
    const r = await action(prev, form);
    if (toast) showToast(r);
    return r;
  }, undefined);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (reset && state?.ok) ref.current?.reset();
  }, [state, reset]);
  return (
    <form ref={ref} onSubmit={submitWith(run)} className={className}>
      {children}
      {!toast && <Message state={state} />}
      <button className={quiet ? "btn-quiet" : "btn"} disabled={pending}>
        {pending ? "Saving…" : submit}
      </button>
    </form>
  );
}

// A small message at the bottom of the screen. Buttons in lists use it, because the row they sit in
// often disappears once the action worked (a cancelled lesson leaves the list).
type Toast = { id: number; state: FormState };
const listeners = new Set<(t: Toast) => void>();
let toastId = 0;
function showToast(state: FormState) {
  if (!state?.ok && !state?.error) return;
  const t = { id: ++toastId, state };
  listeners.forEach((l) => l(t));
}

export function Toaster() {
  const [t, setT] = useState<Toast | null>(null);
  useEffect(() => {
    const on = (x: Toast) => setT(x);
    listeners.add(on);
    return () => {
      listeners.delete(on);
    };
  }, []);
  useEffect(() => {
    if (!t) return;
    const h = setTimeout(() => setT((c) => (c?.id === t.id ? null : c)), 6000);
    return () => clearTimeout(h);
  }, [t]);
  if (!t) return null;
  return (
    <div role="status" className="fixed inset-x-0 bottom-4 z-50 mx-auto w-[calc(100%-2rem)] max-w-md shadow-lg" onClick={() => setT(null)}>
      <Message state={t.state} />
    </div>
  );
}

/** One button that runs a server action (cancel, delete…), with an optional "are you sure". */
export function ActionButton({
  action,
  label,
  confirm,
  className = "btn-quiet",
}: {
  action: () => Promise<FormState | void>;
  label: string;
  confirm?: string;
  className?: string;
}) {
  const [busy, start] = useTransition();
  return (
    <button
      type="button"
      className={className}
      disabled={busy}
      onClick={() => {
        if (confirm && !window.confirm(confirm)) return;
        start(async () => showToast((await action()) ?? undefined));
      }}
    >
      {busy ? "…" : label}
    </button>
  );
}

/** Non-member sign-up: name and mobile, then the code. */
export function JoinForm({ slug, testMode }: { slug: string; testMode: boolean }) {
  const [sent, send, sending] = useActionState(joinRequest.bind(null, slug), undefined);
  const [checked, verify, verifying] = useActionState(joinVerify.bind(null, slug), undefined);
  const [name, setName] = useState("");
  const phone = checked?.phone ?? sent?.phone;
  if (sent?.step !== "code" && checked?.step !== "code") {
    return (
      <form onSubmit={submitWith(send)} className="mt-6 space-y-3">
        <div>
          <label className="label" htmlFor="name">Your name</label>
          <input id="name" name="name" className="input" value={name} onChange={(e) => setName(e.target.value)} required />
        </div>
        <div>
          <label className="label" htmlFor="phone">Mobile number</label>
          <input id="phone" name="phone" inputMode="tel" autoComplete="tel" placeholder="98450 12345" className="input" required />
        </div>
        <Message state={sent} />
        <button className="btn w-full" disabled={sending}>{sending ? "Sending…" : "Send code"}</button>
      </form>
    );
  }
  return (
    <form onSubmit={submitWith(verify)} className="mt-6 space-y-3">
      <input type="hidden" name="phone" value={phone} />
      <input type="hidden" name="name" value={name} />
      <p className="text-sm text-neutral-600">We sent a 6 digit code to {phone}.</p>
      {testMode && <p className="rounded-lg bg-amber-50 p-2 text-sm text-amber-800">Test mode: the code is 123456.</p>}
      <label className="label" htmlFor="code">Code</label>
      <input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} className="input tracking-widest" autoFocus required />
      <Message state={checked} />
      <button className="btn w-full" disabled={verifying}>{verifying ? "Checking…" : "Continue"}</button>
    </form>
  );
}

/** Clubhouse slip: pick a saved item to fill in the price, or type any item. */
export function SlipForm({
  action,
  members,
  items,
}: {
  action: Act;
  members: { id: string; name: string; phone: string }[];
  items: { id: string; name: string; section: string; price: number }[];
}) {
  const [state, run, pending] = useActionState(action, undefined);
  const [item, setItem] = useState("");
  const [price, setPrice] = useState("");
  const [qty, setQty] = useState("1");
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) {
      setItem("");
      setPrice("");
      setQty("1");
    }
  }, [state]);
  const total = (Number(price) || 0) * (Number(qty) || 0);
  return (
    <form ref={ref} onSubmit={submitWith(run)} className="card space-y-3 p-4">
      <h2 className="font-semibold">New charge slip</h2>
      <div>
        <label className="label" htmlFor="slip-member">Member</label>
        <select id="slip-member" name="memberId" className="input" required defaultValue="">
          <option value="" disabled>Choose a member</option>
          {members.map((m) => (
            <option key={m.id} value={m.id}>{m.name} · {m.phone}</option>
          ))}
        </select>
      </div>
      {items.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {items.map((i) => (
            <button
              key={i.id}
              type="button"
              className={`rounded-full border px-3 py-1 text-sm ${item === i.name ? "border-brand bg-brand text-white" : "border-neutral-300 bg-white"}`}
              onClick={() => {
                setItem(i.name);
                setPrice(String(i.price / 100));
              }}
            >
              {i.name} ₹{(i.price / 100).toLocaleString("en-IN")}
            </button>
          ))}
        </div>
      )}
      <div className="grid grid-cols-[1fr_6rem_5rem] gap-2">
        <div>
          <label className="label" htmlFor="slip-item">Item</label>
          <input id="slip-item" name="item" className="input" value={item} onChange={(e) => setItem(e.target.value)} required />
        </div>
        <div>
          <label className="label" htmlFor="slip-price">Price (₹)</label>
          <input id="slip-price" name="price" inputMode="decimal" className="input" value={price} onChange={(e) => setPrice(e.target.value)} required />
        </div>
        <div>
          <label className="label" htmlFor="slip-qty">Qty</label>
          <input id="slip-qty" name="quantity" inputMode="numeric" className="input" value={qty} onChange={(e) => setQty(e.target.value)} />
        </div>
      </div>
      <p className="text-sm text-neutral-600">Total ₹{total.toLocaleString("en-IN")} plus GST, added to the member&apos;s bill.</p>
      <Message state={state} />
      <button className="btn" disabled={pending}>{pending ? "Saving…" : "Add to bill"}</button>
    </form>
  );
}

/** Range desk: book a bay for a member or a walk-in visitor. */
export function RangeDeskForm({
  action,
  date,
  slots,
  bays,
  maxBuckets,
  members,
}: {
  action: Act;
  date: string;
  slots: string[];
  bays: number;
  maxBuckets: number;
  members: { id: string; name: string }[];
}) {
  const [state, run, pending] = useActionState(action, undefined);
  const [who, setWho] = useState<"member" | "walkin">("walkin");
  return (
    <form onSubmit={submitWith(run)} className="card space-y-3 p-4">
      <h2 className="font-semibold">Book a bay</h2>
      <input type="hidden" name="date" value={date} />
      <div className="inline-flex rounded-lg border border-neutral-200 p-1 text-sm">
        {(["walkin", "member"] as const).map((w) => (
          <button key={w} type="button" onClick={() => setWho(w)} className={`rounded-md px-3 py-1 ${who === w ? "bg-brand text-white" : ""}`}>
            {w === "walkin" ? "Visitor (pays at desk)" : "Member (on bill)"}
          </button>
        ))}
      </div>
      {who === "member" ? (
        <div>
          <label className="label" htmlFor="rd-member">Member</label>
          <select id="rd-member" name="memberId" className="input" required defaultValue="">
            <option value="" disabled>Choose a member</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>{m.name}</option>
            ))}
          </select>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="label" htmlFor="rd-name">Visitor name</label>
            <input id="rd-name" name="guestName" className="input" required />
          </div>
          <div>
            <label className="label" htmlFor="rd-phone">Mobile (optional)</label>
            <input id="rd-phone" name="guestPhone" inputMode="tel" className="input" />
          </div>
        </div>
      )}
      <div className="grid grid-cols-3 gap-2">
        <div>
          <label className="label" htmlFor="rd-time">Time</label>
          <select id="rd-time" name="time" className="input">
            {slots.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="rd-bay">Bay</label>
          <select id="rd-bay" name="bay" className="input" defaultValue="">
            <option value="">Any free</option>
            {Array.from({ length: bays }, (_, i) => (
              <option key={i} value={i + 1}>{i + 1}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="rd-buckets">Buckets</label>
          <select id="rd-buckets" name="buckets" className="input" defaultValue="1">
            {Array.from({ length: maxBuckets + 1 }, (_, i) => (
              <option key={i} value={i}>{i}</option>
            ))}
          </select>
        </div>
      </div>
      {who === "walkin" && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="paid" /> Paid now
        </label>
      )}
      <Message state={state} />
      <button className="btn" disabled={pending}>{pending ? "Saving…" : "Book bay"}</button>
    </form>
  );
}

type Rzp = { open: () => void };

/** Non-members paying a fee online. Only shown when Razorpay is switched on. */
export function PayFeeOnline({ slug, feeId }: { slug: string; feeId: string }) {
  const [state, setState] = useState<FormState>();
  const [busy, start] = useTransition();
  const pay = () =>
    start(async () => {
      const res = await startVisitorPayment(slug, feeId);
      if (res.error || !res.order) return setState({ error: res.error });
      const w = window as unknown as { Razorpay?: new (o: Record<string, unknown>) => Rzp };
      if (!w.Razorpay) {
        await new Promise<void>((ok, fail) => {
          const s = document.createElement("script");
          s.src = "https://checkout.razorpay.com/v1/checkout.js";
          s.onload = () => ok();
          s.onerror = () => fail(new Error("Could not load the payment page."));
          document.body.appendChild(s);
        }).catch((e: Error) => setState({ error: e.message }));
      }
      if (!w.Razorpay) return;
      const o = res.order;
      new w.Razorpay({
        key: o.keyId,
        order_id: o.orderId,
        amount: o.amount,
        currency: "INR",
        name: o.club,
        prefill: { name: o.name, contact: o.phone },
        handler: async (r: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) =>
          setState(await confirmVisitorPayment(slug, r)),
      }).open();
    });
  if (state?.ok) return <Message state={state} />;
  return (
    <span className="inline-flex flex-col gap-1">
      <button className="btn" disabled={busy} onClick={pay}>{busy ? "Opening…" : "Pay online"}</button>
      <Message state={state} />
    </span>
  );
}
