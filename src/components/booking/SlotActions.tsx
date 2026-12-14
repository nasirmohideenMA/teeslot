"use client";

import { useState, useTransition } from "react";
import { joinBooking, joinWaitlist, leaveWaitlist } from "@/lib/booking-actions";
import type { FormState } from "@/lib/actions";
import { Message } from "../Message";

export default function SlotActions({
  slug,
  date,
  time,
  tee,
  bookingId,
  openSpots,
  waitlistId,
  offered = false,
  waitPlace,
  canWait,
  queue,
}: {
  slug: string;
  date: string;
  time: string;
  tee: string;
  bookingId: string | null;
  openSpots: number;
  waitlistId: string | null;
  /** A free spot is being held for this member: the green note above says so. */
  offered?: boolean;
  waitPlace: number;
  canWait: boolean;
  queue: number;
}) {
  const [state, setState] = useState<FormState>();
  const [busy, start] = useTransition();
  const run = (fn: () => Promise<FormState>) => start(async () => setState(await fn()));

  return (
    <div className="space-y-3">
      {bookingId && (
        <>
          <p className="text-sm text-neutral-600">
            {openSpots} {openSpots === 1 ? "spot is" : "spots are"} open in this group. Joining counts as your booking for the day.
          </p>
          <button className="btn w-full" disabled={busy || !!state?.ok} onClick={() => run(() => joinBooking(slug, bookingId))}>
            {busy ? "Joining…" : "Join this group"}
          </button>
        </>
      )}
      {waitlistId && offered ? (
        <button className="btn-quiet w-full" disabled={busy} onClick={() => run(() => leaveWaitlist(slug, waitlistId))}>
          No thanks, leave the waitlist
        </button>
      ) : waitlistId ? (
        <div className="card p-3 text-sm">
          <p>{waitPlace > 0 ? `You're number ${waitPlace} on the waitlist.` : "You're on the waitlist."} We&apos;ll send you a WhatsApp if a spot frees up.</p>
          <button className="btn-quiet mt-2" disabled={busy} onClick={() => run(() => leaveWaitlist(slug, waitlistId))}>
            Leave the waitlist
          </button>
        </div>
      ) : (
        canWait && (
          <>
            <p className="text-sm text-neutral-600">
              This tee time is full.{queue ? ` ${queue} ${queue === 1 ? "member is" : "members are"} waiting.` : ""} Join the waitlist and
              we&apos;ll send you a WhatsApp if a spot frees up.
            </p>
            <button className="btn w-full" disabled={busy} onClick={() => run(() => joinWaitlist(slug, date, time, tee))}>
              Join the waitlist
            </button>
          </>
        )
      )}
      {/* Once on the waitlist, the card above already says so. */}
      {!(state?.ok && waitlistId) && <Message state={state} />}
    </div>
  );
}
