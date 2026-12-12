"use client";

import { useActionState, useState } from "react";
import { rsvpEvent } from "@/lib/events-actions";
import { Message } from "../Message";
import { useKeptForm } from "../useKeptForm";

export default function RsvpForm({
  slug,
  eventId,
  family,
  prices,
  gstRate,
  online,
  placesLeft,
}: {
  slug: string;
  eventId: string;
  family: { id: string; name: string }[];
  prices: { member: number; family: number; guest: number }; // paise
  gstRate: number;
  online: boolean;
  placesLeft: number | null;
}) {
  const [state, action, pending] = useActionState(rsvpEvent.bind(null, slug, eventId), undefined);
  const kept = useKeptForm(state, action);
  const [picked, setPicked] = useState<string[]>([]);
  const [guests, setGuests] = useState("");
  const guestCount = guests.split(/[\n,]/).filter((g) => g.trim()).length;
  const people = 1 + picked.length + guestCount;
  const total = prices.member + picked.length * prices.family + guestCount * prices.guest;
  const rupees = (p: number) => `₹${(p / 100).toLocaleString("en-IN")}`;

  if (state?.ok) return <Message state={state} />;
  return (
    <form ref={kept.ref} onSubmit={kept.onSubmit} className="card mt-4 space-y-4 p-4">
      <h2 className="font-semibold">Count me in</h2>
      {family.length > 0 && (
        <fieldset>
          <legend className="label">Family coming with you{prices.family ? ` (${rupees(prices.family)} each)` : ""}</legend>
          <div className="space-y-2">
            {family.map((f) => (
              <label key={f.id} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  name="family"
                  value={f.id}
                  checked={picked.includes(f.id)}
                  onChange={(e) => setPicked(e.target.checked ? [...picked, f.id] : picked.filter((x) => x !== f.id))}
                  className="size-5"
                />
                {f.name}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <div>
        <label className="label" htmlFor="guests">Guests{prices.guest ? ` (${rupees(prices.guest)} each)` : ""}</label>
        <textarea id="guests" name="guests" rows={2} className="input" placeholder="One name per line" value={guests} onChange={(e) => setGuests(e.target.value)} />
      </div>
      {online ? (
        <fieldset className="space-y-2">
          <legend className="label">How would you like to pay?</legend>
          <label className="flex items-center gap-2"><input type="radio" name="pay" value="bill" defaultChecked className="size-5" /> On my club bill</label>
          <label className="flex items-center gap-2"><input type="radio" name="pay" value="online" className="size-5" /> Pay now online (UPI or card)</label>
        </fieldset>
      ) : (
        total > 0 && <input type="hidden" name="pay" value="bill" />
      )}
      <div className="flex items-baseline justify-between border-t border-neutral-100 pt-3">
        <span className="text-sm text-neutral-600">{people} {people === 1 ? "person" : "people"}</span>
        <span className="font-semibold">
          {total ? `${rupees(total)}${gstRate ? " + GST" : ""}` : "Free"}
          {total > 0 && !online && <span className="block text-right text-xs font-normal text-neutral-500">on your club bill</span>}
        </span>
      </div>
      {placesLeft != null && people > placesLeft && <p className="text-sm text-red-700">Only {placesLeft} places left.</p>}
      <Message state={state} />
      <button className="btn w-full" disabled={pending}>{pending ? "Saving…" : "Confirm"}</button>
    </form>
  );
}
