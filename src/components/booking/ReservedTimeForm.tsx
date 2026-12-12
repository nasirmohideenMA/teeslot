"use client";

import { useActionState, useState } from "react";
import { saveReservedTime } from "@/lib/booking-actions";
import { DAY_NAMES } from "@/lib/booking";
import PlayerPicker, { type MemberOption } from "../PlayerPicker";
import { Message } from "../Message";

export default function ReservedTimeForm({
  slug,
  groups,
  members,
  tees,
}: {
  slug: string;
  groups: { id: string; name: string }[];
  members: MemberOption[];
  tees: string[];
}) {
  const [state, action, pending] = useActionState(saveReservedTime.bind(null, slug), undefined);
  const [groupId, setGroupId] = useState("");
  return (
    <form action={action} className="card mt-3 space-y-3 p-4 text-sm" key={state?.ok}>
      <div>
        <label className="label" htmlFor="groupId">Group</label>
        <select id="groupId" name="groupId" className="input" value={groupId} onChange={(e) => setGroupId(e.target.value)}>
          <option value="">New group…</option>
          {groups.map((g) => (
            <option key={g.id} value={g.id}>{g.name}</option>
          ))}
        </select>
      </div>
      {!groupId && (
        <>
          <div>
            <label className="label" htmlFor="rg-name">Group name</label>
            <input id="rg-name" name="name" className="input" placeholder="Ladies" />
          </div>
          <div>
            <div className="label">Members who can book these times</div>
            <PlayerPicker members={members} exclude={[]} slotsLeft={200} maxGuests={0} guestFee={0} />
          </div>
        </>
      )}
      <div>
        <div className="label">Every</div>
        <div className="flex flex-wrap gap-3">
          {DAY_NAMES.map((d, i) => (
            <label key={d} className="flex items-center gap-1">
              <input type="checkbox" name="weekday" value={i} /> {d}
            </label>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <div>
          <label className="label" htmlFor="rt-start">From</label>
          <input id="rt-start" type="time" name="start" className="input" required />
        </div>
        <div>
          <label className="label" htmlFor="rt-end">To</label>
          <input id="rt-end" type="time" name="end" className="input" required />
        </div>
        <div>
          <label className="label" htmlFor="rt-tee">Tee</label>
          <select id="rt-tee" name="tee" className="input">
            <option value="">Both tees</option>
            {tees.map((t) => (
              <option key={t} value={t}>Hole {t}</option>
            ))}
          </select>
        </div>
      </div>
      <Message state={state} />
      <button className="btn w-full" disabled={pending}>Save reserved time</button>
    </form>
  );
}
