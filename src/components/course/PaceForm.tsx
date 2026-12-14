"use client";

import { useActionState } from "react";
import { savePace } from "@/lib/course-actions";
import { Message } from "../Message";

export default function PaceForm({ slug, minutes, nine }: { slug: string; minutes: number; nine: number }) {
  const [state, action, pending] = useActionState(savePace.bind(null, slug), undefined);
  return (
    <form action={action} className="card space-y-2 p-4 text-sm">
      <h2 className="font-semibold">Pace of play</h2>
      <p className="text-neutral-600">
        How long a round should take. Groups behind this pace are shown to the desk, and players see their time while playing.
      </p>
      {[
        { key: "9", label: "9 holes", value: nine },
        { key: "18", label: "18 holes", value: minutes },
      ].map((r) => (
        <div key={r.key} className="flex items-end gap-2">
          <span className="w-16 pb-2 font-medium">{r.label}</span>
          <div>
            <label className="label" htmlFor={`pace-h${r.key}`}>Hours</label>
            <input id={`pace-h${r.key}`} name={`hours${r.key}`} inputMode="numeric" className="input w-20" defaultValue={Math.floor(r.value / 60)} />
          </div>
          <div>
            <label className="label" htmlFor={`pace-m${r.key}`}>Minutes</label>
            <input id={`pace-m${r.key}`} name={`minutes${r.key}`} inputMode="numeric" className="input w-20" defaultValue={r.value % 60} />
          </div>
        </div>
      ))}
      <button className="btn" disabled={pending}>Save</button>
      <Message state={state} />
    </form>
  );
}
