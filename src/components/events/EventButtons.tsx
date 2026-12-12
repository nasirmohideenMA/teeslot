"use client";

import { useState, useTransition } from "react";
import { announceEvent, cancelEvent, cancelRsvp } from "@/lib/events-actions";
import type { FormState } from "@/lib/actions";
import { Message } from "../Message";

export function CancelRsvpButton({ slug, rsvpId, label = "Cancel my reply" }: { slug: string; rsvpId: string; label?: string }) {
  const [state, setState] = useState<FormState>();
  const [busy, start] = useTransition();
  return (
    <div className="space-y-2">
      <button
        className="btn-quiet"
        disabled={busy}
        onClick={() => confirm("Cancel this reply?") && start(async () => setState(await cancelRsvp(slug, rsvpId)))}
      >
        {busy ? "Cancelling…" : label}
      </button>
      <Message state={state} />
    </div>
  );
}

export function AnnounceButton({ slug, eventId }: { slug: string; eventId: string }) {
  const [state, setState] = useState<FormState>();
  const [busy, start] = useTransition();
  return (
    <div className="space-y-2">
      <button
        className="btn-quiet"
        disabled={busy}
        onClick={() => confirm("Send a WhatsApp message about this event to every member?") && start(async () => setState(await announceEvent(slug, eventId)))}
      >
        {busy ? "Sending…" : "WhatsApp all members"}
      </button>
      <Message state={state} />
    </div>
  );
}

export function CancelEventButton({ slug, eventId }: { slug: string; eventId: string }) {
  const [busy, start] = useTransition();
  return (
    <button
      className="btn-quiet text-red-700"
      disabled={busy}
      onClick={() =>
        confirm("Cancel this event? Everyone who replied is told and any charge is taken off their bill.") &&
        start(() => cancelEvent(slug, eventId))
      }
    >
      {busy ? "Cancelling…" : "Cancel event"}
    </button>
  );
}
