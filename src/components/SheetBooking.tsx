"use client";

import Link from "next/link";
import { useActionState, useState, useTransition } from "react";
import { cancelBooking, moveBooking, setCheckedIn } from "@/lib/actions";
import { setNoShow, setPlayerArrived } from "@/lib/booking-actions";
import type { Booking } from "@/lib/data";
import { formatTime } from "@/lib/time";
import { Message } from "./Message";

export default function SheetBooking({
  slug,
  booking: b,
  freeSlots,
  late = false,
}: {
  slug: string;
  booking: Booking;
  freeSlots: string[];
  /** Tee time is more than a few minutes past: players not checked in show as "not arrived". */
  late?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [busy, start] = useTransition();
  const [moveState, move, moving] = useActionState(moveBooking.bind(null, slug), undefined);
  const checkedIn = b.status === "checked_in";
  const arrived = b.players.filter((p) => p.arrived).length;
  const missing = late ? b.players.filter((p) => p.member_id && !p.arrived && !p.no_show).length : 0;
  const extras = [
    `${b.holes} holes`,
    b.buggies ? `${b.buggies} ${b.buggies === 1 ? "buggy" : "buggies"}` : "",
    b.caddies ? `${b.caddies} ${b.caddies === 1 ? "caddie" : "caddies"}` : "",
  ].filter(Boolean);

  return (
    <div
      className={`rounded-lg border px-3 py-2 ${
        checkedIn ? "border-green-300 bg-green-50" : missing ? "border-amber-300 bg-amber-50" : "border-neutral-200 bg-white"
      }`}
    >
      <button className="w-full text-left" onClick={() => setOpen(!open)}>
        <div className="font-medium">
          {b.players.map((p, i) => (
            <span key={p.id} className={p.no_show ? "text-red-700 line-through" : p.arrived ? "text-green-800" : ""}>
              {i > 0 ? ", " : ""}
              {p.arrived ? "✓ " : ""}
              {p.is_guest ? `${p.name} (G)` : p.name}
            </span>
          ))}
        </div>
        <div className="text-xs text-neutral-500">
          {checkedIn ? "Checked in" : arrived ? `${arrived} of ${b.players.length} arrived` : `${b.players.length} ${b.players.length === 1 ? "player" : "players"}`}
          {missing ? <span className="text-amber-800"> · {missing} not arrived</span> : null}
          {" · "}
          {extras.join(" · ")}
          {b.notes ? ` · ${b.notes}` : ""}
        </div>
      </button>
      {open && (
        <div className="mt-2 space-y-2 border-t border-neutral-100 pt-2">
          <ul className="space-y-1 text-sm">
            {b.players.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-1">
                <span>
                  {p.name}
                  {p.is_guest ? " (guest)" : ""}
                  {p.no_show ? <span className="ml-1 text-xs text-red-700">No-show</span> : null}
                  {!p.no_show && !p.arrived && late && p.member_id ? <span className="ml-1 text-xs text-amber-800">Not arrived</span> : null}
                </span>
                <span className="flex gap-1">
                  <button
                    className="min-h-9 rounded border border-neutral-300 px-3 text-xs"
                    disabled={busy}
                    onClick={() => start(() => setPlayerArrived(slug, p.id, !p.arrived))}
                  >
                    {p.arrived ? "Undo arrived" : "Arrived"}
                  </button>
                  {p.member_id && (
                    <button
                      className="min-h-9 rounded border border-red-200 px-3 text-xs text-red-700"
                      disabled={busy}
                      onClick={() => {
                        if (p.no_show || confirm(`Mark ${p.name} as a no-show? They get a WhatsApp warning.`))
                          start(() => setNoShow(slug, p.id, !p.no_show));
                      }}
                    >
                      {p.no_show ? "Undo no-show" : "No-show"}
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <button
              className="btn-quiet"
              disabled={busy}
              onClick={() => start(() => setCheckedIn(slug, b.id, !checkedIn))}
            >
              {checkedIn ? "Undo check-in" : "Check in group"}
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
