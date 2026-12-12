"use client";

import { useState, useTransition } from "react";
import { selfCheckIn } from "@/lib/booking-actions";
import type { FormState } from "@/lib/actions";
import { Message } from "../Message";

export default function CheckinButton({ slug, code }: { slug: string; code: string }) {
  const [state, setState] = useState<FormState>();
  const [busy, start] = useTransition();
  return (
    <div className="mt-4 space-y-3">
      {!state?.ok && (
        <button className="btn w-full py-4 text-lg" disabled={busy} onClick={() => start(async () => setState(await selfCheckIn(slug, code)))}>
          {busy ? "Checking in…" : "Check me in"}
        </button>
      )}
      <Message state={state} />
    </div>
  );
}
