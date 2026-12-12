"use client";

import { useActionState } from "react";
import { savePace } from "@/lib/course-actions";
import { Message } from "../Message";

export default function PaceForm({ slug, minutes }: { slug: string; minutes: number }) {
  const [state, action, pending] = useActionState(savePace.bind(null, slug), undefined);
  return (
    <form action={action} className="card space-y-2 p-4 text-sm">
      <h2 className="font-semibold">Pace of play</h2>
      <p className="text-neutral-600">How long 18 holes should take. Groups behind this pace are flagged for the desk.</p>
      <div className="flex items-end gap-2">
        <div>
          <label className="label" htmlFor="pace-h">Hours</label>
          <input id="pace-h" name="hours" inputMode="numeric" className="input w-20" defaultValue={Math.floor(minutes / 60)} />
        </div>
        <div>
          <label className="label" htmlFor="pace-m">Minutes</label>
          <input id="pace-m" name="minutes" inputMode="numeric" className="input w-20" defaultValue={minutes % 60} />
        </div>
        <button className="btn" disabled={pending}>Save</button>
      </div>
      <Message state={state} />
    </form>
  );
}
