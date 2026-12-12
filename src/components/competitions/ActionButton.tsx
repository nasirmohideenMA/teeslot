"use client";

import { useState, useTransition } from "react";
import type { FormState } from "@/lib/actions";
import { Message } from "../Message";

/** A button that runs a server action and shows what happened. */
export default function ActionButton({
  action,
  label,
  busyLabel = "Working…",
  confirm,
  quiet,
  className = "",
}: {
  action: () => Promise<FormState>;
  label: string;
  busyLabel?: string;
  confirm?: string;
  quiet?: boolean;
  className?: string;
}) {
  const [state, setState] = useState<FormState>();
  const [busy, start] = useTransition();
  return (
    <div className={`space-y-2 ${className}`}>
      <button
        type="button"
        className={quiet ? "btn-quiet" : "btn"}
        disabled={busy}
        onClick={() => {
          if (confirm && !window.confirm(confirm)) return;
          start(async () => setState(await action()));
        }}
      >
        {busy ? busyLabel : label}
      </button>
      <Message state={state} />
    </div>
  );
}
