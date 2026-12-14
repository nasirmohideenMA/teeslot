"use client";

import { useActionState } from "react";
import { saveMyGhin } from "@/lib/score-actions";
import { Message } from "../Message";

/** A member's own GHIN number; the secretary brings in the index from GHIN. */
export default function MyGhinForm({ slug, ghin }: { slug: string; ghin: string | null }) {
  const [state, action, pending] = useActionState(saveMyGhin.bind(null, slug), undefined);
  return (
    <details className="fold card px-4" data-testid="my-ghin">
      <summary>{ghin ? `GHIN number ${ghin}` : "Add your GHIN number"}</summary>
      <form action={action} className="space-y-2 pb-4">
        <input name="ghin" inputMode="numeric" defaultValue={ghin ?? ""} className="input" aria-label="GHIN number" placeholder="e.g. 1234567" />
        <p className="text-xs text-muted">The secretary updates your official index from GHIN.</p>
        <Message state={state} />
        <button className="btn w-full" disabled={pending}>{pending ? "Saving…" : "Save"}</button>
      </form>
    </details>
  );
}
