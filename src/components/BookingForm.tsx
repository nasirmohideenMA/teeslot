"use client";

import { useActionState, useState } from "react";
import { createBooking } from "@/lib/actions";
import PlayerPicker, { type MemberOption } from "./PlayerPicker";
import { Message } from "./Message";

export type SavedGroup = { id: string; name: string; members: { id: string; name: string }[] };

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
  groups = [],
  buggies,
  caddieRate = 0,
  myGreenFee = 0,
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
  groups?: SavedGroup[];
  /** Buggies free for an 18 and a 9 hole round, and the rate; null when the club has none. */
  buggies?: { free18: number; free9: number; rate: number } | null;
  caddieRate?: number;
  myGreenFee?: number;
  initialPlayers?: MemberOption[];
}) {
  const [state, action, pending] = useActionState(createBooking.bind(null, slug), undefined);
  const [bookerId, setBookerId] = useState(staffMode ? "" : me.id);
  const [holes, setHoles] = useState<9 | 18>(18);
  const free = buggies ? (holes === 9 ? buggies.free9 : buggies.free18) : 0;
  const slot = (
    <>
      <input type="hidden" name="date" value={date} />
      <input type="hidden" name="time" value={time} />
      <input type="hidden" name="tee" value={tee} />
      <input type="hidden" name="holes" value={holes} />
    </>
  );

  return (
    <div className="mt-4 space-y-3">
      <div className="inline-flex w-full rounded-lg border border-neutral-200 bg-white p-1 text-sm" role="group" aria-label="Holes">
        {([18, 9] as const).map((h) => (
          <button
            key={h}
            type="button"
            onClick={() => setHoles(h)}
            className={`flex-1 rounded-md px-4 py-1.5 ${holes === h ? "bg-brand text-white" : "text-neutral-700"}`}
          >
            {h} holes
          </button>
        ))}
      </div>

      {!staffMode && groups.length > 0 && (
        <div className="space-y-2">
          <h2 className="font-medium">Book your regular group</h2>
          {groups.map((g) => (
            <form key={g.id} action={action}>
              {slot}
              {g.members.filter((m) => m.id !== me.id).slice(0, maxPlayers - 1).map((m) => (
                <input key={m.id} type="hidden" name="memberId" value={m.id} />
              ))}
              <button className="card w-full p-3 text-left hover:border-brand" disabled={pending}>
                <div className="font-medium text-brand">Book now with {g.name}</div>
                <div className="text-xs text-neutral-500">{g.members.map((m) => (m.id === me.id ? "You" : m.name)).join(", ")}</div>
              </button>
            </form>
          ))}
          <p className="text-center text-xs text-neutral-500">or pick players yourself</p>
        </div>
      )}

      <form action={action} className="space-y-3">
        {slot}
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
            <div className="text-xs text-neutral-500">
              Member{myGreenFee > 0 ? ` · green fee ₹${myGreenFee.toLocaleString("en-IN")} + GST on your bill` : ""}
            </div>
          </div>
        )}

        <PlayerPicker members={members} exclude={[bookerId]} slotsLeft={maxPlayers - 1} maxGuests={staffMode ? maxPlayers : maxGuests} guestFee={guestFee} initial={initialPlayers} />

        {(buggies || caddieRate > 0) && (
          <div className="card grid grid-cols-2 gap-3 p-3">
            {buggies && (
              <div>
                <label className="label" htmlFor="buggies">Buggy</label>
                <select id="buggies" name="buggies" className="input" defaultValue="0" key={`b${holes}`}>
                  {Array.from({ length: Math.min(free, 2) + 1 }, (_, n) => (
                    <option key={n} value={n}>{n === 0 ? "None" : `${n} ${n === 1 ? "buggy" : "buggies"}`}</option>
                  ))}
                </select>
                <p className="mt-1 text-xs text-neutral-500">
                  {free ? `${free} free at this time` : "None free at this time"}
                  {buggies.rate ? ` · ₹${buggies.rate.toLocaleString("en-IN")} each` : ""}
                </p>
              </div>
            )}
            {caddieRate > 0 && (
              <div>
                <label className="label" htmlFor="caddies">Caddie</label>
                <select id="caddies" name="caddies" className="input" defaultValue="0">
                  {Array.from({ length: maxPlayers + 1 }, (_, n) => (
                    <option key={n} value={n}>{n === 0 ? "None" : `${n} ${n === 1 ? "caddie" : "caddies"}`}</option>
                  ))}
                </select>
                <p className="mt-1 text-xs text-neutral-500">₹{caddieRate.toLocaleString("en-IN")} each</p>
              </div>
            )}
          </div>
        )}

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
        {(guestFee > 0 || buggies?.rate || caddieRate > 0) && !staffMode && (
          <p className="text-center text-xs text-neutral-500">Guest fees, buggies and caddies go on your club account.</p>
        )}
      </form>
    </div>
  );
}
