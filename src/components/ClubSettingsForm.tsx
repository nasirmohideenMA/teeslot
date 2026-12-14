"use client";

import { useActionState } from "react";
import Fold from "@/components/ui/Fold";
import { saveClub } from "@/lib/actions";
import type { Rules } from "@/lib/rules";
import { Message } from "./Message";

type Part = "club" | "times" | "rules" | "fees";

/** One form saves all of these; a settings page shows only some parts and carries the rest as hidden fields. */
export default function ClubSettingsForm({
  slug,
  club,
  rules,
  parts = ["club", "times", "rules", "fees"],
}: {
  slug: string;
  club: { name: string; brandColor: string; deskPhone: string };
  rules: Rules;
  parts?: Part[];
}) {
  const [state, action, pending] = useActionState(saveClub.bind(null, slug), undefined);
  const categories = Object.entries(rules.categoryWindowDays)
    .map(([k, v]) => `${k}: ${v}`)
    .join("\n");

  const show = (p: Part) => parts.includes(p);
  const hidden = (values: Record<string, string | number>) =>
    Object.entries(values).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />);

  return (
    <form action={action} className="space-y-5">
      {show("club") ? (
        <Group title="Club" open={parts[0] === "club"}>
          <Field label="Club name" name="name" defaultValue={club.name} wide />
          <Field label="Colour" name="brandColor" type="color" defaultValue={club.brandColor} />
          <Field label="Desk phone" name="deskPhone" defaultValue={club.deskPhone} />
        </Group>
      ) : (
        hidden({ name: club.name, brandColor: club.brandColor, deskPhone: club.deskPhone })
      )}

      {show("times") ? (
        <Group title="Tee times" open={parts[0] === "times"}>
          <Field label="Minutes between tee times" name="intervalMin" type="number" defaultValue={rules.intervalMin} />
          <Field label="Starting holes (comma separated)" name="startTees" defaultValue={rules.startTees.join(", ")} />
          <Field label="Weekday first tee" name="weekdayFirst" type="time" defaultValue={rules.weekday.first} />
          <Field label="Weekday last tee" name="weekdayLast" type="time" defaultValue={rules.weekday.last} />
          <Field label="Weekend first tee" name="weekendFirst" type="time" defaultValue={rules.weekend.first} />
          <Field label="Weekend last tee" name="weekendLast" type="time" defaultValue={rules.weekend.last} />
        </Group>
      ) : (
        hidden({
          intervalMin: rules.intervalMin,
          startTees: rules.startTees.join(", "),
          weekdayFirst: rules.weekday.first,
          weekdayLast: rules.weekday.last,
          weekendFirst: rules.weekend.first,
          weekendLast: rules.weekend.last,
        })
      )}

      {show("rules") ? (
        <Group title="Booking rules" open={parts[0] === "rules"}>
          <Field label="Days ahead members can book" name="windowDays" type="number" defaultValue={rules.windowDays} />
          <Field label="New day opens at" name="releaseTime" type="time" defaultValue={rules.releaseTime} />
          <Field label="Players per group" name="maxPlayers" type="number" defaultValue={rules.maxPlayers} />
          <Field label="Guests per booking" name="maxGuests" type="number" defaultValue={rules.maxGuests} />
          <Field
            label="Bookings per member per day (0 = no limit)"
            name="maxBookingsPerDay"
            type="number"
            defaultValue={rules.maxBookingsPerDay}
          />
          <Field
            label="Upcoming bookings per member (0 = no limit)"
            name="maxUpcoming"
            type="number"
            defaultValue={rules.maxUpcoming}
          />
          <Field
            label="Cancel up to (hours before)"
            name="cancelCutoffHours"
            type="number"
            defaultValue={rules.cancelCutoffHours}
          />
          <Field
            label="Days for a partner to confirm a score (then the secretary)"
            name="confirmDays"
            type="number"
            defaultValue={rules.confirmDays}
          />
          <div>
            <label className="label" htmlFor="handicapSource">Handicap for net scores and competitions</label>
            <select id="handicapSource" name="handicapSource" className="input" defaultValue={rules.handicapSource}>
              <option value="ghin">GHIN index where entered, else club handicap</option>
              <option value="club">Club handicap for everyone</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="cat">
              Booking window by category (optional)
            </label>
            <textarea
              id="cat"
              name="categoryWindowDays"
              rows={2}
              className="input"
              defaultValue={categories}
              placeholder="Junior: 3"
            />
            <p className="mt-1 text-xs text-neutral-500">One per line, e.g. &quot;Junior: 3&quot;.</p>
          </div>
        </Group>
      ) : (
        hidden({
          windowDays: rules.windowDays,
          releaseTime: rules.releaseTime,
          maxPlayers: rules.maxPlayers,
          maxGuests: rules.maxGuests,
          maxBookingsPerDay: rules.maxBookingsPerDay,
          maxUpcoming: rules.maxUpcoming,
          cancelCutoffHours: rules.cancelCutoffHours,
          confirmDays: rules.confirmDays,
          handicapSource: rules.handicapSource,
          categoryWindowDays: categories,
        })
      )}

      {show("fees") ? (
        <Group title="Guest fees (₹)" open={parts[0] === "fees"}>
          <Field label="Weekday" name="guestFeeWeekday" type="number" defaultValue={rules.guestFeeWeekday} />
          <Field label="Weekend" name="guestFeeWeekend" type="number" defaultValue={rules.guestFeeWeekend} />
        </Group>
      ) : (
        hidden({ guestFeeWeekday: rules.guestFeeWeekday, guestFeeWeekend: rules.guestFeeWeekend })
      )}

      <Message state={state} />
      <button className="btn w-full sm:w-auto" disabled={pending}>
        {pending ? "Saving…" : "Save settings"}
      </button>
    </form>
  );
}

function Group({ title, open, children }: { title: string; open?: boolean; children: React.ReactNode }) {
  return (
    <Fold title={title} open={open} grid>
      {children}
    </Fold>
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
    <div className={wide ? "sm:col-span-2" : ""}>
      <label className="label" htmlFor={name}>
        {label}
      </label>
      <input
        id={name}
        name={name}
        type={type}
        defaultValue={defaultValue}
        min={type === "number" ? 0 : undefined}
        className={`input ${type === "color" ? "h-11 p-1" : ""}`}
      />
    </div>
  );
}
