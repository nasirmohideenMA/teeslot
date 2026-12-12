"use client";

import { useActionState } from "react";
import type { FormState } from "@/lib/actions";
import { Message } from "../Message";

/** A small form for a server action, with its message underneath. */
export default function ActionForm({
  action,
  submit,
  children,
  className = "",
  quiet,
}: {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  submit: string;
  children: React.ReactNode;
  className?: string;
  quiet?: boolean;
}) {
  const [state, run, pending] = useActionState(action, undefined);
  return (
    <form action={run} className={className}>
      {children}
      <button className={quiet ? "btn-quiet" : "btn"} disabled={pending}>{pending ? "Saving…" : submit}</button>
      {(state?.error || state?.ok) && (
        <div className="basis-full">
          <Message state={state} />
        </div>
      )}
    </form>
  );
}
