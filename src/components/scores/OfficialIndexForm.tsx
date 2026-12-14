"use client";

import { useActionState } from "react";
import { saveOfficialIndex } from "@/lib/score-actions";
import { Message } from "../Message";

/** Secretary: GHIN number and official index, typed in from GHIN until the app is linked to it. */
export default function OfficialIndexForm({ slug, memberId, ghin, index }: { slug: string; memberId: string; ghin: string | null; index: string }) {
  const [state, action, pending] = useActionState(saveOfficialIndex.bind(null, slug, memberId), undefined);
  return (
    <details className="fold card mt-4 px-4" data-testid="official-index">
      <summary>Official GHIN index</summary>
      <form action={action} className="space-y-3 pb-4">
        <div className="grid grid-cols-2 gap-2">
          <label className="text-sm">
            <span className="label">GHIN number</span>
            <input name="ghin" inputMode="numeric" defaultValue={ghin ?? ""} className="input" />
          </label>
          <label className="text-sm">
            <span className="label">Index</span>
            <input name="index" inputMode="decimal" defaultValue={index} placeholder="e.g. 14.2" className="input" />
          </label>
        </div>
        <Message state={state} />
        <button className="btn w-full" disabled={pending}>{pending ? "Saving…" : "Save"}</button>
      </form>
    </details>
  );
}
