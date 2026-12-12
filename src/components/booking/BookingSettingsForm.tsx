"use client";

import { useActionState } from "react";
import { saveBookingSettings } from "@/lib/booking-actions";
import type { Rules } from "@/lib/rules";
import { categoryFeesToText, windowsToText } from "@/lib/booking";
import { Message } from "../Message";

export default function BookingSettingsForm({ slug, rules }: { slug: string; rules: Rules }) {
  const [state, action, pending] = useActionState(saveBookingSettings.bind(null, slug), undefined);
  return (
    <form action={action} className="mt-4 space-y-5">
      <Group title="Guests">
        <Area
          label="Times guests may not play (optional)"
          name="noGuestTimes"
          defaultValue={windowsToText(rules.noGuestTimes)}
          placeholder="Weekends 05:30-08:00"
          help='One per line, e.g. "Weekends 05:30-08:00" or "Sat, Sun 05:30-08:00". Empty = guests any time.'
        />
        <Field label="Rounds per month for the same guest (0 = no limit)" name="guestMonthlyLimit" defaultValue={rules.guestMonthlyLimit} wide />
      </Group>

      <Group title="Juniors">
        <Field label="Junior categories contain the word(s)" name="juniorWords" type="text" defaultValue={rules.juniorWords.join(", ")} wide />
        <Area
          label="Times juniors may book on their own (optional)"
          name="juniorTimes"
          defaultValue={windowsToText(rules.juniorTimes)}
          placeholder="Weekdays 14:00-17:00"
          help="Outside these times a junior needs an adult from their family in the group. Empty = juniors can book any time."
        />
      </Group>

      <Group title="Green fees by category (₹, for affiliate or reciprocal members)">
        <Area
          label="Category: weekday, weekend"
          name="greenFees"
          defaultValue={categoryFeesToText(rules.greenFees)}
          placeholder="Affiliate: 1500, 2000"
          help="Charged to the player's bill when booked, credited if cancelled. Set a shorter booking window for the category in the booking rules above."
        />
      </Group>

      <Group title="Buggies and caddies">
        <Field label="Buggies the club has (0 = none)" name="buggyCount" defaultValue={rules.buggyCount} />
        <Field label="Buggy rate per round (₹)" name="buggyRate" defaultValue={rules.buggyRate} />
        <Field label="Caddie rate per round (₹, 0 = not offered)" name="caddieRate" defaultValue={rules.caddieRate} wide />
      </Group>

      <Group title="Waitlist, check-in and reminders">
        <Field label="Minutes to take a waitlist spot" name="waitlistOfferMin" defaultValue={rules.waitlistOfferMin} />
        <Field label="Check-in opens (minutes before)" name="checkinBeforeMin" defaultValue={rules.checkinBeforeMin} />
        <Field label="Not arrived after (minutes)" name="noShowAfterMin" defaultValue={rules.noShowAfterMin} />
        <Field label="Reminder the evening before at" name="reminderTime" type="time" defaultValue={rules.reminderTime} />
      </Group>

      <Message state={state} />
      <button className="btn" disabled={pending}>{pending ? "Saving…" : "Save booking extras"}</button>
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

function Field({ label, name, type = "number", defaultValue, wide }: { label: string; name: string; type?: string; defaultValue: string | number; wide?: boolean }) {
  return (
    <div className={wide ? "col-span-2" : ""}>
      <label className="label" htmlFor={name}>{label}</label>
      <input id={name} name={name} type={type} defaultValue={defaultValue} min={type === "number" ? 0 : undefined} className="input" />
    </div>
  );
}

function Area({ label, name, defaultValue, placeholder, help }: { label: string; name: string; defaultValue: string; placeholder: string; help: string }) {
  return (
    <div className="col-span-2">
      <label className="label" htmlFor={name}>{label}</label>
      <textarea id={name} name={name} rows={2} className="input" defaultValue={defaultValue} placeholder={placeholder} />
      <p className="mt-1 text-xs text-neutral-500">{help}</p>
    </div>
  );
}
