"use client";

import { useActionState, useState } from "react";
import { createBooking } from "@/lib/actions";
import PlayerPicker, { type MemberOption } from "./PlayerPicker";
import { Message } from "./Message";

export default function BookingForm({
  slug,
  date,
  time,
  tee,
  me,
  members,
  maxPlayers,
  maxGuests,
  guestFee,
  staffMode,
  initialPlayers,
}: {
  slug: string;
  date: string;
  time: string;
  tee: string;
  me: { id: string; name: string };
  members: MemberOption[];
  maxPlayers: number;
  maxGuests: number;
  guestFee: number;
  staffMode: boolean;
  initialPlayers?: MemberOption[];
}) {
  const [state, action, pending] = useActionState(createBooking.bind(null, slug), undefined);
  const [bookerId, setBookerId] = useState(staffMode ? "" : me.id);

  return (
    <form action={action} className="mt-4 space-y-3">
      <input type="hidden" name="date" value={date} />
      <input type="hidden" name="time" value={time} />
      <input type="hidden" name="tee" value={tee} />
      {staffMode && <input type="hidden" name="staffMode" value="1" />}

      <h2 className="font-medium">Players</h2>
      {staffMode ? (
        <div className="card p-3">
          <label className="label" htmlFor="booker">Booking for</label>
          <select id="booker" name="bookerId" className="input" value={bookerId} onChange={(e) => setBookerId(e.target.value)} required>
            <option value="">Choose a member</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>{m.name}</option>
            ))}
          </select>
          <p className="mt-2 text-xs text-neutral-500">Staff bookings skip the booking window and limits.</p>
        </div>
      ) : (
        <div className="card p-3">
          <div className="font-medium">{me.name} (you)</div>
          <div className="text-xs text-neutral-500">Member</div>
        </div>
      )}

      <PlayerPicker members={members} exclude={[bookerId]} slotsLeft={maxPlayers - 1} maxGuests={staffMode ? maxPlayers : maxGuests} guestFee={guestFee} initial={initialPlayers} />

      {staffMode && (
        <div>
          <label className="label" htmlFor="notes">Note (optional)</label>
          <input id="notes" name="notes" className="input" placeholder="e.g. Booked by phone" />
        </div>
      )}

      <Message state={state} />
      <button className="btn w-full" disabled={pending || !bookerId}>
        {pending ? "Booking…" : "Confirm booking"}
      </button>
      {guestFee > 0 && !staffMode && (
        <p className="text-center text-xs text-neutral-500">Guest fees go on your club account.</p>
      )}
    </form>
  );
}
