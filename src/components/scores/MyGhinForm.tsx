"use client";

import { useActionState } from "react";
import { saveMyGhin } from "@/lib/score-actions";
import { Message } from "../Message";

/** A member's own GHIN number and Handicap Index, if they have one (shown for information). */
export default function MyGhinForm({ slug, ghin, index }: { slug: string; ghin: string | null; index: string }) {
  const [state, action, pending] = useActionState(saveMyGhin.bind(null, slug), undefined);
  return (
    <details className="fold card px-4" data-testid="my-ghin">
      <summary>{index ? `Handicap Index ${index}` : ghin ? `GHIN number ${ghin}` : "Add your Handicap Index (if you have one)"}</summary>
      <form action={action} className="space-y-2 pb-4">
        <label className="label" htmlFor="my-index">Handicap Index</label>
        <input id="my-index" name="index" inputMode="decimal" defaultValue={index} className="input" placeholder="e.g. 12.4" />
        <label className="label" htmlFor="my-ghin">GHIN number</label>
        <input id="my-ghin" name="ghin" inputMode="numeric" defaultValue={ghin ?? ""} className="input" placeholder="e.g. 1234567" />
        <p className="text-xs text-muted">Shown for information. Net scores and competitions use your club handicap.</p>
        <Message state={state} />
        <button className="btn w-full" disabled={pending}>{pending ? "Saving…" : "Save"}</button>
      </form>
    </details>
  );
}
