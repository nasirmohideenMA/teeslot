"use client";

import { useActionState } from "react";
import { addBlock } from "@/lib/actions";
import { Message } from "./Message";

export default function BlockForm({ slug, date, tees }: { slug: string; date: string; tees: string[] }) {
  const [state, action, pending] = useActionState(addBlock.bind(null, slug), undefined);
  return (
    <form action={action} className="card mt-3 grid grid-cols-2 gap-2 p-3 text-sm">
      <input type="hidden" name="date" value={date} />
      <div>
        <label className="label">From</label>
        <input type="time" name="start" className="input" required />
      </div>
      <div>
        <label className="label">To</label>
        <input type="time" name="end" className="input" required />
      </div>
      <div>
        <label className="label">Tee</label>
        <select name="tee" className="input">
          <option value="">Both tees</option>
          {tees.map((t) => (
            <option key={t} value={t}>Hole {t}</option>
          ))}
        </select>
      </div>
      <div>
        <label className="label">Reason</label>
        <input name="reason" className="input" placeholder="Tournament" required />
      </div>
      <label className="col-span-2 flex items-start gap-2">
        <input type="checkbox" name="closure" className="mt-1" />
        <span>
          Close the course (rain, event): cancel every booking in these hours, credit their fees and tell the players by WhatsApp
        </span>
      </label>
      <div className="col-span-2">
        <Message state={state} />
      </div>
      <button className="btn col-span-2" disabled={pending}>Block these times</button>
    </form>
  );
}
