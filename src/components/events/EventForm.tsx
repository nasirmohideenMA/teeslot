"use client";

import { useActionState } from "react";
import { saveEvent } from "@/lib/events-actions";
import { Message } from "../Message";
import { useKeptForm } from "../useKeptForm";

export type EventValues = {
  title: string;
  description: string;
  date: string;
  start: string;
  end: string;
  venue: string;
  capacity: number;
  priceMember: number;
  priceFamily: number;
  priceGuest: number;
  rsvpBy: string;
};

export default function EventForm({ slug, id, v }: { slug: string; id: string | null; v: EventValues }) {
  const [state, action, pending] = useActionState(saveEvent.bind(null, slug, id), undefined);
  const kept = useKeptForm(state, action);
  return (
    <form ref={kept.ref} onSubmit={kept.onSubmit} className="card mt-4 grid grid-cols-2 gap-3 p-4">
      <F label="Event name" name="title" v={v.title} wide placeholder="e.g. Diwali family evening" />
      <div className="col-span-2">
        <label className="label" htmlFor="description">What is happening</label>
        <textarea id="description" name="description" rows={4} className="input" defaultValue={v.description} />
      </div>
      <F label="Date" name="date" v={v.date} type="date" />
      <F label="Venue (optional)" name="venue" v={v.venue} placeholder="Clubhouse lawn" />
      <F label="Starts (blank if not fixed)" name="start" v={v.start} type="time" />
      <F label="Ends (optional)" name="end" v={v.end} type="time" />
      <F label="Places (0 = no limit)" name="capacity" v={v.capacity} type="number" />
      <F label="Reply by" name="rsvpBy" v={v.rsvpBy} type="date" />
      <fieldset className="col-span-2 grid grid-cols-3 gap-3">
        <legend className="label">Price per person (₹, before GST, 0 = free)</legend>
        <F label="Member" name="priceMember" v={v.priceMember} type="number" />
        <F label="Family member" name="priceFamily" v={v.priceFamily} type="number" />
        <F label="Guest" name="priceGuest" v={v.priceGuest} type="number" />
      </fieldset>
      <div className="col-span-2 space-y-3">
        <Message state={state} />
        <button className="btn" disabled={pending}>{pending ? "Saving…" : id ? "Save changes" : "Create event"}</button>
      </div>
    </form>
  );
}

function F({ label, name, v, type = "text", wide, placeholder }: { label: string; name: string; v: string | number; type?: string; wide?: boolean; placeholder?: string }) {
  return (
    <div className={wide ? "col-span-2" : ""}>
      <label className="label" htmlFor={name}>{label}</label>
      <input id={name} name={name} type={type} min={type === "number" ? 0 : undefined} step={type === "number" ? "any" : undefined} defaultValue={v} placeholder={placeholder} className="input" />
    </div>
  );
}
