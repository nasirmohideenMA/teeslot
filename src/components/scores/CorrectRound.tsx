"use client";

import { useActionState } from "react";
import { correctRound } from "@/lib/score-actions";
import { Message } from "../Message";

/** Secretary (or the person the club allows): change a round's strokes and putts after it was confirmed. */
export default function CorrectRound({ slug, id, holes, scores, putts }: { slug: string; id: string; holes: number[]; scores: number[]; putts: number[] | null }) {
  const [state, action, pending] = useActionState(correctRound.bind(null, slug, id), undefined);
  return (
    <details className="fold card mt-4 px-4" data-testid="correct-round">
      <summary>Correct this score</summary>
      <form action={action} className="space-y-3 pb-4">
        <div className="grid grid-cols-[3rem_1fr_1fr] items-center gap-x-2 gap-y-1 text-sm">
          <span className="text-xs text-muted">Hole</span>
          <span className="text-xs text-muted">Strokes</span>
          <span className="text-xs text-muted">Putts</span>
          {holes.map((h, i) => (
            <div key={h} className="contents">
              <span>{h}</span>
              <input name={`h${h}`} inputMode="numeric" defaultValue={scores[i]} className="input min-h-9 py-1" aria-label={`Hole ${h} strokes`} />
              <input name={`p${h}`} inputMode="numeric" defaultValue={putts?.[i] ?? ""} className="input min-h-9 py-1" aria-label={`Hole ${h} putts`} />
            </div>
          ))}
        </div>
        <Message state={state} />
        <button className="btn w-full" disabled={pending}>{pending ? "Saving…" : "Save the change"}</button>
      </form>
    </details>
  );
}
