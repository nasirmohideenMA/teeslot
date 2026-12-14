"use client";

import { startTransition, useActionState } from "react";
import { saveTeeSet } from "@/lib/score-actions";
import type { TeeSet } from "@/lib/handicap";
import { Message } from "../Message";

export default function TeeSetForm({ slug, tee }: { slug: string; tee?: TeeSet }) {
  const [state, action, pending] = useActionState(saveTeeSet.bind(null, slug), undefined);
  return (
    <form
      onSubmit={(e) => {
        // Keep what was typed if the server says something needs fixing (a plain form action clears it).
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
      className="grid grid-cols-3 gap-3">
      <div>
        <label className="label" htmlFor="tee-name">Tees</label>
        <input id="tee-name" name="name" className="input" defaultValue={tee?.name} placeholder="White" />
      </div>
      <div>
        <label className="label" htmlFor="rating">Course rating</label>
        <input id="rating" name="rating" inputMode="decimal" className="input" defaultValue={tee?.rating} placeholder="70.4" />
      </div>
      <div>
        <label className="label" htmlFor="slope">Slope</label>
        <input id="slope" name="slope" inputMode="numeric" className="input" defaultValue={tee?.slope} placeholder="113" />
      </div>
      <div className="col-span-3">
        <label className="label" htmlFor="par">Par, holes 1 to 18</label>
        <input id="par" name="par" className="input font-mono text-sm" defaultValue={tee?.par.join(" ")} placeholder="4 4 3 5 4 4 3 5 4 4 4 3 5 4 4 3 5 4" />
      </div>
      <div className="col-span-3">
        <label className="label" htmlFor="strokeIndex">Stroke index, holes 1 to 18</label>
        <input id="strokeIndex" name="strokeIndex" className="input font-mono text-sm" defaultValue={tee?.stroke_index.join(" ")} placeholder="1 3 5 7 9 11 13 15 17 2 4 6 8 10 12 14 16 18" />
        <p className="mt-1 text-xs text-neutral-500">From the scorecard. Same name updates the tees.</p>
      </div>
      <div className="col-span-3">
        <label className="label" htmlFor="yards">Yards, holes 1 to 18 (optional)</label>
        <input id="yards" name="yards" className="input font-mono text-sm" defaultValue={tee?.yards?.join(" ")} placeholder="340 357 528 482 348 129 312 447 439 346 352 522 478 225 166 337 498 422" />
      </div>
      <div>
        <label className="label" htmlFor="ladiesRating">Ladies&apos; rating</label>
        <input id="ladiesRating" name="ladiesRating" inputMode="decimal" className="input" defaultValue={tee?.ladies_rating ?? undefined} placeholder="72.1" />
      </div>
      <div>
        <label className="label" htmlFor="ladiesSlope">Ladies&apos; slope</label>
        <input id="ladiesSlope" name="ladiesSlope" inputMode="numeric" className="input" defaultValue={tee?.ladies_slope ?? undefined} placeholder="126" />
      </div>
      <div className="col-span-3 space-y-2">
        <Message state={state} />
        <button className="btn" disabled={pending}>{pending ? "Saving…" : "Save tees"}</button>
      </div>
    </form>
  );
}
