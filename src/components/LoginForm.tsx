"use client";

import { useActionState } from "react";
import { requestCode, verifySignIn } from "@/lib/actions";
import { Message } from "./Message";

export default function LoginForm({ slug, testMode }: { slug: string; testMode: boolean }) {
  const [sent, send, sending] = useActionState(requestCode.bind(null, slug), undefined);
  const [checked, verify, verifying] = useActionState(verifySignIn.bind(null, slug), undefined);
  const phone = checked?.phone ?? sent?.phone;
  const name = sent?.name;
  const codeStep = sent?.step === "code" || checked?.step === "code";

  if (!codeStep) {
    return (
      <form action={send} className="mt-6 space-y-3">
        <label className="label" htmlFor="phone">Mobile number</label>
        <input id="phone" name="phone" inputMode="tel" autoComplete="tel" placeholder="98450 12345" className="input" required />
        <Message state={sent} />
        <button className="btn w-full" disabled={sending}>{sending ? "Sending…" : "Send code"}</button>
      </form>
    );
  }
  return (
    <form action={verify} className="mt-6 space-y-3">
      <input type="hidden" name="phone" value={phone} />
      {name && <p className="text-lg font-semibold">Hello, {name}</p>}
      <p className="text-sm text-neutral-600">We sent a 6 digit code to {phone}.</p>
      {testMode && (
        <p className="rounded-lg bg-amber-50 p-2 text-sm text-amber-800">Test mode: the code is 123456.</p>
      )}
      <label className="label" htmlFor="code">Code</label>
      <input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} className="input tracking-widest" autoFocus required />
      <Message state={checked} />
      <button className="btn w-full" disabled={verifying}>{verifying ? "Checking…" : "Sign in"}</button>
      <a href={`/${slug}/login`} className="btn-quiet w-full">{name ? "Not you? Use another number" : "Use another number"}</a>
    </form>
  );
}
