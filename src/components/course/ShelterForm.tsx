"use client";

import { useActionState } from "react";
import { saveSheltered } from "@/lib/course-actions";
import { Message } from "../Message";

/** Secretary ticks the holes sheltered by trees; the wind shown and used there is lower than on open holes. */
export default function ShelterForm({ slug, sheltered }: { slug: string; sheltered: number[] }) {
  const [state, action, pending] = useActionState(saveSheltered.bind(null, slug), undefined);
  return (
    <form action={action} className="card space-y-3 p-4 text-sm" data-testid="sheltered-form">
      <h2 className="font-semibold">Wind on each hole</h2>
      <p className="text-neutral-600">Tick the holes sheltered by trees. Players there see less wind than on open holes.</p>
      <div className="grid grid-cols-6 gap-2">
        {Array.from({ length: 18 }, (_, i) => i + 1).map((h) => (
          <label key={h} className="flex min-h-11 cursor-pointer items-center justify-center rounded-lg border border-black/10 font-semibold has-[:checked]:border-brand has-[:checked]:bg-brand has-[:checked]:text-white">
            <input type="checkbox" name="sheltered" value={h} defaultChecked={sheltered.includes(h)} className="sr-only" aria-label={`Hole ${h} sheltered`} />
            {h}
          </label>
        ))}
      </div>
      <p className="text-xs text-neutral-500">Ticked = sheltered. Not ticked = open.</p>
      <button className="btn" disabled={pending}>Save</button>
      <Message state={state} />
    </form>
  );
}
