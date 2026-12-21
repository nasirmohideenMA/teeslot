"use client";

import { useActionState } from "react";
import { playAsGuest } from "@/lib/guest-actions";
import { Message } from "../Message";

export default function GuestForm({ slug }: { slug: string }) {
  const [state, action, pending] = useActionState(playAsGuest.bind(null, slug), undefined);
  return (
    <form action={action} className="space-y-4" data-testid="guest-form">
      <div>
        <label className="label" htmlFor="g-name">Your name</label>
        <input id="g-name" name="name" autoComplete="name" defaultValue={state?.name} className="input text-lg" required minLength={2} maxLength={60} />
      </div>
      <div>
        <label className="label" htmlFor="g-phone">Mobile number</label>
        <input id="g-phone" name="phone" inputMode="tel" autoComplete="tel" defaultValue={state?.phone} placeholder="98450 12345" className="input num text-lg tracking-wide" required />
      </div>
      <div>
        <label className="label" htmlFor="g-hcp">Club handicap</label>
        <input id="g-hcp" name="handicap" inputMode="decimal" defaultValue={state?.hcp} placeholder="e.g. 14" className="input num text-lg" />
      </div>
      <Message state={state} />
      <button className="btn min-h-14 w-full text-lg" disabled={pending}>{pending ? "Opening…" : "Play"}</button>
    </form>
  );
}
