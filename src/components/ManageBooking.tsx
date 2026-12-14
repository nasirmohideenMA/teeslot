"use client";

import { useActionState, useState, useTransition } from "react";
import { cancelBooking, updatePlayers, type FormState } from "@/lib/actions";
import PlayerPicker, { type MemberOption } from "./PlayerPicker";
import { Message } from "./Message";

export default function ManageBooking({
  slug,
  bookingId,
  players,
  members,
  exclude,
  maxPlayers,
  maxGuests,
  guestFee,
  canCancel,
  guestFeeKept = false,
  cutoffHours,
  deskPhone,
}: {
  slug: string;
  bookingId: string;
  players: { id: string; name: string; locked: boolean; guest: boolean }[];
  members: MemberOption[];
  exclude: string[];
  maxPlayers: number;
  maxGuests: number;
  guestFee: number;
  canCancel: boolean;
  /** Inside the cancel limit the club keeps the fee of a removed guest. */
  guestFeeKept?: boolean;
  cutoffHours: number;
  deskPhone: string | null;
}) {
  const [editing, setEditing] = useState(false);
  const [state, action, pending] = useActionState(updatePlayers.bind(null, slug, bookingId), undefined);
  const [cancelState, setCancelState] = useState<FormState>();
  const [cancelling, startCancel] = useTransition();
  const [remove, setRemove] = useState<string[]>([]);

  if (cancelState?.ok) return <Message state={cancelState} />;

  return (
    <div className="mt-6 space-y-3">
      {!editing ? (
        <button className="btn-quiet w-full" onClick={() => setEditing(true)}>Change players</button>
      ) : (
        <form
          action={async (fd) => {
            await action(fd);
            setRemove([]);
          }}
          className="space-y-3"
        >
          <h2 className="font-medium">Change players</h2>
          {players.map((p) => (
            <label key={p.id} className="card flex items-center justify-between p-3">
              <span className={remove.includes(p.id) ? "text-neutral-400 line-through" : ""}>{p.name}</span>
              {p.locked ? (
                <span className="text-xs text-neutral-500">Host</span>
              ) : (
                <span className="flex items-center gap-2 text-sm text-red-600">
                  <input
                    type="checkbox"
                    name="remove"
                    value={p.id}
                    checked={remove.includes(p.id)}
                    onChange={(e) =>
                      setRemove(e.target.checked ? [...remove, p.id] : remove.filter((x) => x !== p.id))
                    }
                  />
                  Remove
                </span>
              )}
            </label>
          ))}
          {guestFeeKept && players.some((p) => p.guest) && (
            <p className="text-xs text-neutral-500">A guest removed now still pays the guest fee.</p>
          )}
          <PlayerPicker
            key={players.map((p) => p.id).join()}
            members={members}
            exclude={exclude}
            slotsLeft={maxPlayers - players.length + remove.length}
            maxGuests={maxGuests - players.filter((p) => p.guest && !remove.includes(p.id)).length}
            guestFee={guestFee}
          />
          <Message state={state} />
          <div className="flex gap-2">
            <button type="button" className="btn-quiet flex-1" onClick={() => setEditing(false)}>Done</button>
            <button className="btn flex-1" disabled={pending}>{pending ? "Saving…" : "Save players"}</button>
          </div>
        </form>
      )}

      {canCancel ? (
        <button
          className="btn-quiet w-full border-red-200 text-base text-red-700"
          disabled={cancelling}
          onClick={() => {
            if (!confirm("Cancel this booking?")) return;
            startCancel(async () => setCancelState(await cancelBooking(slug, bookingId)));
          }}
        >
          {cancelling ? "Cancelling…" : "Cancel booking"}
        </button>
      ) : (
        <p className="text-center text-sm text-neutral-500">
          It is less than {cutoffHours} hours to tee off. To cancel, please call the desk
          {deskPhone ? (
            <>
              {" "}on <a className="underline" href={`tel:${deskPhone}`}>{deskPhone}</a>
            </>
          ) : null}
          .
        </p>
      )}
      <Message state={cancelState} />
    </div>
  );
}
