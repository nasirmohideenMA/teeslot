"use client";

import { useState, useTransition } from "react";
import { runBilling } from "@/lib/billing-actions";
import type { FormState } from "@/lib/actions";
import { Message } from "../Message";

export default function RunBilling({ slug, fy }: { slug: string; fy: string }) {
  const [state, setState] = useState<FormState>();
  const [busy, start] = useTransition();
  const run = (what: "dues" | "interest", ask: string) => {
    if (!confirm(ask)) return;
    start(async () => setState(await runBilling(slug, what)));
  };
  return (
    <div className="card mt-4 space-y-2 p-4">
      <div className="flex flex-wrap gap-2">
        <button
          className="btn"
          disabled={busy}
          onClick={() => run("dues", `Send ${fy} dues invoices to every member who has not been invoiced yet?`)}
        >
          Invoice yearly dues
        </button>
        <button
          className="btn-quiet"
          disabled={busy}
          onClick={() => run("interest", "Add this month's late interest to every account with overdue dues?")}
        >
          Add this month&apos;s late interest
        </button>
      </div>
      <p className="text-xs text-neutral-500">
        Both are safe to press again: nobody is charged twice for the same year or month. New members joining
        later get their share of the year when you press it again.
      </p>
      <Message state={state} />
    </div>
  );
}
