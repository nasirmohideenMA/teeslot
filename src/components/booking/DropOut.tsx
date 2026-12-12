"use client";

import { useState, useTransition } from "react";
import { dropOut } from "@/lib/booking-actions";
import type { FormState } from "@/lib/actions";
import { Message } from "../Message";

export default function DropOut({ slug, bookingId, booker }: { slug: string; bookingId: string; booker: string }) {
  const [state, setState] = useState<FormState>();
  const [busy, start] = useTransition();
  if (state?.ok) return <div className="mt-6"><Message state={state} /></div>;
  return (
    <div className="mt-6 space-y-2">
      <p className="text-sm text-neutral-600">{booker} added you to this tee time. Can&apos;t make it?</p>
      <button
        className="w-full rounded-lg border border-red-200 bg-white px-4 py-2.5 font-medium text-red-700"
        disabled={busy}
        onClick={() => {
          if (confirm("Drop out of this tee time?")) start(async () => setState(await dropOut(slug, bookingId)));
        }}
      >
        {busy ? "Dropping out…" : "Drop out"}
      </button>
      <Message state={state} />
    </div>
  );
}
