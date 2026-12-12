"use client";

import Link from "next/link";
import { useActionState, useState, useTransition } from "react";
import { cancelBooking, moveBooking, setCheckedIn } from "@/lib/actions";
import type { Booking } from "@/lib/data";
import { formatTime } from "@/lib/time";
import { Message } from "./Message";

export default function SheetBooking({ slug, booking: b, freeSlots }: { slug: string; booking: Booking; freeSlots: string[] }) {
  const [open, setOpen] = useState(false);
  const [busy, start] = useTransition();
  const [moveState, move, moving] = useActionState(moveBooking.bind(null, slug), undefined);
  const checkedIn = b.status === "checked_in";

  return (
    <div className={`rounded-lg border px-3 py-2 ${checkedIn ? "border-green-300 bg-green-50" : "border-neutral-200 bg-white"}`}>
      <button className="w-full text-left" onClick={() => setOpen(!open)}>
        <div className="font-medium">
          {b.players.map((p) => (p.is_guest ? `${p.name} (G)` : p.name)).join(", ")}
        </div>
        <div className="text-xs text-neutral-500">
          {checkedIn ? "Checked in" : `${b.players.length} players`}
          {b.notes ? ` · ${b.notes}` : ""}
        </div>
      </button>
      {open && (
        <div className="mt-2 space-y-2 border-t border-neutral-100 pt-2">
          <div className="flex flex-wrap gap-2">
            <button
              className="btn-quiet"
              disabled={busy}
              onClick={() => start(() => setCheckedIn(slug, b.id, !checkedIn))}
            >
              {checkedIn ? "Undo check-in" : "Check in"}
            </button>
            <Link className="btn-quiet" href={`/${slug}/bookings/${b.id}`}>Players</Link>
            <button
              className="btn-quiet text-red-700"
              disabled={busy}
              onClick={() => {
                if (confirm("Cancel this booking?")) start(async () => void (await cancelBooking(slug, b.id)));
              }}
            >
              Cancel
            </button>
          </div>
          <form action={move} className="flex gap-2">
            <input type="hidden" name="bookingId" value={b.id} />
            <select name="to" className="input py-1.5 text-sm" required defaultValue="">
              <option value="" disabled>Move to…</option>
              {freeSlots.map((s) => {
                const [t, tee] = s.split("|");
                return (
                  <option key={s} value={s}>
                    {formatTime(t)} · Hole {tee}
                  </option>
                );
              })}
            </select>
            <button className="btn-quiet" disabled={moving}>Move</button>
          </form>
          <Message state={moveState} />
        </div>
      )}
    </div>
  );
}
