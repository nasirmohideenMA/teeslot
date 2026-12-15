"use client";

import Link from "@/components/ui/Link";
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

  const noShows = b.players.filter((p) => p.no_show).length;
  // One status per group, colour-coded the same everywhere on the sheet.
  const status = checkedIn || (arrived > 0 && arrived === b.players.length)
    ? { label: "Checked in", tone: "done" as const }
    : missing
      ? { label: `${missing} not arrived`, tone: "late" as const }
      : arrived
        ? { label: `${arrived} of ${b.players.length} in`, tone: "part" as const }
        : { label: "Booked", tone: "booked" as const };
  const tone = {
    done: { bar: "before:bg-brand", pill: "bg-brand-soft text-brand" },
    part: { bar: "before:bg-brand-tint", pill: "bg-sunken text-ink-soft" },
    late: { bar: "before:bg-amber-500", pill: "bg-amber-50 text-amber-800" },
    booked: { bar: "before:bg-line-strong", pill: "bg-sunken text-muted" },
  }[status.tone];

  return (
    <div
      className={`relative overflow-hidden rounded-[var(--radius-control)] border bg-white pl-1 transition-shadow before:absolute before:inset-y-0 before:left-0 before:w-1 ${tone.bar} ${
        open ? "border-line-strong shadow-[var(--shadow-raised)]" : "border-line/70 shadow-[var(--shadow-card)] hover:border-line-strong"
      }`}
    >
      <button className="block w-full px-3 py-2.5 text-left" onClick={() => setOpen(!open)} aria-expanded={open}>
        <div className="flex items-start gap-2">
          {/* Two names per line, always in the same place, so the eye can run down the sheet. */}
          <div className="grid min-h-[2.6em] min-w-0 flex-1 grid-cols-2 content-start gap-x-3 gap-y-0.5 leading-snug">
            {b.players.map((p) => (
              <span key={p.id} className="flex min-w-0 items-center gap-1" title={p.name}>
                <span
                  className={`truncate ${
                    p.no_show ? "text-red-700 line-through" : p.arrived ? "font-medium text-ink" : "font-medium text-ink-soft"
                  }`}
                >
                  {p.name}
                </span>
                {p.is_guest && (
                  <span className="shrink-0 rounded bg-sunken px-1 py-px text-[10px] font-semibold text-muted" title="Guest">
                    G
                  </span>
                )}
              </span>
            ))}
          </div>
          <span className={`hidden shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap md:inline ${tone.pill}`}>
            {status.label}
          </span>
        </div>
        <div className="mt-1 text-xs text-muted">
          <span className={`md:hidden ${status.tone === "late" ? "font-medium text-amber-800" : status.tone === "done" ? "font-medium text-brand" : ""}`}>
            {status.label} ·{" "}
          </span>
          {b.players.length} {b.players.length === 1 ? "player" : "players"} · {extras.join(" · ")}
          {noShows ? <span className="text-red-700"> · {noShows} no-show</span> : null}
          {b.notes ? <span className="italic"> · {b.notes}</span> : ""}
        </div>
      </button>
      {open && (
        <div className="space-y-3 border-t border-line px-3 pt-3 pb-3">
          <ul className="divide-y divide-line">
            {b.players.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                <span className="min-w-0 text-sm">
                  <span className={p.no_show ? "text-red-700 line-through" : "font-medium"}>{p.name}</span>
                  {p.is_guest ? <span className="text-muted"> · guest</span> : null}
                  {p.no_show ? <span className="ml-1.5 text-xs font-medium text-red-700">No-show</span> : null}
                  {!p.no_show && !p.arrived && late && p.member_id ? (
                    <span className="ml-1.5 text-xs font-medium text-amber-800">Not arrived</span>
                  ) : null}
                </span>
                <span className="flex gap-1.5">
                  <button
                    className={`min-h-10 rounded-[var(--radius-control)] border px-3 text-xs font-medium transition-colors ${
                      p.arrived
                        ? "border-brand bg-brand text-white hover:bg-brand-dark"
                        : "border-line-strong bg-white text-ink hover:bg-canvas"
                    }`}
                    disabled={busy}
                    aria-pressed={p.arrived}
                    onClick={() => start(() => setPlayerArrived(slug, p.id, !p.arrived))}
                  >
                    {p.arrived ? "✓ Arrived" : "Arrived"}
                  </button>
                  {p.member_id && (
                    <button
                      className={`min-h-10 rounded-[var(--radius-control)] border px-3 text-xs font-medium transition-colors ${
                        p.no_show ? "border-red-600 bg-red-600 text-white hover:bg-red-700" : "border-line-strong bg-white text-red-700 hover:bg-red-50"
                      }`}
                      disabled={busy}
                      aria-pressed={p.no_show}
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
              className={checkedIn ? "btn-quiet btn-sm min-h-10" : "btn btn-sm min-h-10"}
              disabled={busy}
              onClick={() => start(() => setCheckedIn(slug, b.id, !checkedIn))}
            >
              {checkedIn ? "Undo check-in" : "Check in group"}
            </button>
            <Link className="btn-quiet btn-sm min-h-10" href={`/${slug}/bookings/${b.id}`}>Players</Link>
            <button
              className="btn-quiet btn-sm min-h-10 ml-auto text-red-700"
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
            <select name="to" className="input min-h-10 py-1.5 text-sm" required defaultValue="">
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
            <button className="btn-quiet btn-sm min-h-10" disabled={moving}>Move</button>
          </form>
          <Message state={moveState} />
        </div>
      )}
    </div>
  );
}
