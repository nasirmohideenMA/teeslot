"use client";

import { useActionState } from "react";
import { saveClub } from "@/lib/actions";
import type { Rules } from "@/lib/rules";
import { Message } from "./Message";

export default function ClubSettingsForm({
  slug,
  club,
  rules,
}: {
  slug: string;
  club: { name: string; brandColor: string; deskPhone: string };
  rules: Rules;
}) {
  const [state, action, pending] = useActionState(saveClub.bind(null, slug), undefined);
  const categories = Object.entries(rules.categoryWindowDays)
    .map(([k, v]) => `${k}: ${v}`)
    .join("\n");

  return (
    <form action={action} className="mt-4 space-y-5">
      <Group title="Club">
        <Field label="Club name" name="name" defaultValue={club.name} wide />
        <Field label="Colour" name="brandColor" type="color" defaultValue={club.brandColor} />
        <Field label="Desk phone" name="deskPhone" defaultValue={club.deskPhone} />
      </Group>

      <Group title="Tee times">
        <Field label="Minutes between tee times" name="intervalMin" type="number" defaultValue={rules.intervalMin} />
        <Field label="Starting holes (comma separated)" name="startTees" defaultValue={rules.startTees.join(", ")} />
        <Field label="Weekday first tee" name="weekdayFirst" type="time" defaultValue={rules.weekday.first} />
        <Field label="Weekday last tee" name="weekdayLast" type="time" defaultValue={rules.weekday.last} />
        <Field label="Weekend first tee" name="weekendFirst" type="time" defaultValue={rules.weekend.first} />
        <Field label="Weekend last tee" name="weekendLast" type="time" defaultValue={rules.weekend.last} />
      </Group>

      <Group title="Booking rules">
        <Field label="Days ahead members can book" name="windowDays" type="number" defaultValue={rules.windowDays} />
        <Field label="New day opens at" name="releaseTime" type="time" defaultValue={rules.releaseTime} />
        <Field label="Players per group" name="maxPlayers" type="number" defaultValue={rules.maxPlayers} />
        <Field label="Guests per booking" name="maxGuests" type="number" defaultValue={rules.maxGuests} />
        <Field label="Bookings per member per day (0 = no limit)" name="maxBookingsPerDay" type="number" defaultValue={rules.maxBookingsPerDay} />
        <Field label="Upcoming bookings per member (0 = no limit)" name="maxUpcoming" type="number" defaultValue={rules.maxUpcoming} />
        <Field label="Cancel up to (hours before)" name="cancelCutoffHours" type="number" defaultValue={rules.cancelCutoffHours} />
        <div className="col-span-2">
          <label className="label" htmlFor="cat">Different booking window by category (optional)</label>
          <textarea id="cat" name="categoryWindowDays" rows={2} className="input" defaultValue={categories} placeholder="Junior: 3" />
          <p className="mt-1 text-xs text-neutral-500">One per line, &quot;Category: days&quot;. Leave empty for the same rules for everyone.</p>
        </div>
      </Group>

      <Group title="Guest fees (₹, paid at the desk)">
        <Field label="Weekday" name="guestFeeWeekday" type="number" defaultValue={rules.guestFeeWeekday} />
        <Field label="Weekend" name="guestFeeWeekend" type="number" defaultValue={rules.guestFeeWeekend} />
      </Group>

      <Message state={state} />
      <button className="btn" disabled={pending}>{pending ? "Saving…" : "Save settings"}</button>
    </form>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="card grid grid-cols-2 gap-3 p-4">
      <legend className="px-1 text-sm font-semibold">{title}</legend>
      {children}
    </fieldset>
  );
}

function Field({
  label,
  name,
  type = "text",
  defaultValue,
  wide,
}: {
  label: string;
  name: string;
  type?: string;
  defaultValue: string | number;
  wide?: boolean;
}) {
  return (
    <div className={wide ? "col-span-2" : ""}>
      <label className="label" htmlFor={name}>{label}</label>
      <input id={name} name={name} type={type} defaultValue={defaultValue} min={type === "number" ? 0 : undefined} className={`input ${type === "color" ? "h-11 p-1" : ""}`} />
    </div>
  );
}
