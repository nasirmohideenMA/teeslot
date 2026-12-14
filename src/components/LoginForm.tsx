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
      <form action={send} className="space-y-4">
        <label className="label" htmlFor="phone">Mobile number</label>
        <input id="phone" name="phone" inputMode="tel" autoComplete="tel" placeholder="98450 12345" className="input num text-lg tracking-wide" required />
        <Message state={sent} />
        <button className="btn w-full" disabled={sending}>{sending ? "Sending…" : "Send code"}</button>
      </form>
    );
  }
  return (
    <form action={verify} className="space-y-4">
      <input type="hidden" name="phone" value={phone} />
      <div>
        {name && <p className="text-lg font-semibold">Hello, {name}</p>}
        <p className="mt-0.5 text-sm text-muted">We sent a 6 digit code to <span className="num">{phone}</span>.</p>
      </div>
      {testMode && (
        <p className="note-warn">Test mode: the code is 123456.</p>
      )}
      <label className="label" htmlFor="code">Code</label>
      <input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} className="input num text-center text-xl font-semibold tracking-[0.5em]" autoFocus required />
      <Message state={checked} />
      <button className="btn w-full" disabled={verifying}>{verifying ? "Checking…" : "Sign in"}</button>
      <a href={`/${slug}/login`} className="btn-quiet w-full">{name ? "Not you? Use another number" : "Use another number"}</a>
    </form>
  );
}
