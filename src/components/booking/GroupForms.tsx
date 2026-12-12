"use client";

import { useActionState } from "react";
import { requestStanding, saveRegularGroup } from "@/lib/booking-actions";
import PlayerPicker, { type MemberOption } from "../PlayerPicker";
import { Message } from "../Message";
import { DAY_NAMES_LONG } from "@/lib/booking";

export function NewGroupForm({ slug, me, members, maxPlayers }: { slug: string; me: string; members: MemberOption[]; maxPlayers: number }) {
  const [state, action, pending] = useActionState(saveRegularGroup.bind(null, slug), undefined);
  return (
    <form action={action} className="card mt-3 space-y-3 p-3" key={state?.ok}>
      <div>
        <label className="label" htmlFor="group-name">Group name</label>
        <input id="group-name" name="name" className="input" placeholder="Sunday four-ball" required />
      </div>
      <PlayerPicker members={members} exclude={[me]} slotsLeft={maxPlayers - 1} maxGuests={0} guestFee={0} />
      <Message state={state} />
      <button className="btn w-full" disabled={pending}>{pending ? "Saving…" : "Save group"}</button>
    </form>
  );
}

export function StandingForm({ slug, groupId, times, tees }: { slug: string; groupId: string; times: string[]; tees: string[] }) {
  const [state, action, pending] = useActionState(requestStanding.bind(null, slug, groupId), undefined);
  return (
    <form action={action} className="mt-2 grid grid-cols-2 gap-2 text-sm">
      <select name="weekday" className="input" defaultValue="0" aria-label="Day">
        {DAY_NAMES_LONG.map((d, i) => (
          <option key={d} value={i}>{d}s</option>
        ))}
      </select>
      <select name="time" className="input" defaultValue={times[Math.min(12, times.length - 1)]} aria-label="Tee time">
        {times.map((t) => (
          <option key={t} value={t}>{t}</option>
        ))}
      </select>
      <select name="tee" className="input" aria-label="Starting hole">
        {tees.map((t) => (
          <option key={t} value={t}>Hole {t} start</option>
        ))}
      </select>
      <select name="holes" className="input" aria-label="Holes">
        <option value="18">18 holes</option>
        <option value="9">9 holes</option>
      </select>
      <div className="col-span-2">
        <Message state={state} />
      </div>
      <button className="btn-quiet col-span-2" disabled={pending}>Ask for this weekly tee time</button>
    </form>
  );
}
