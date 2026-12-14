"use client";

import { useState } from "react";

export type MemberOption = { id: string; name: string; category: string };

/** Search the member list and add guests. Renders hidden inputs memberId[] and guest[]. */
export default function PlayerPicker({
  members,
  exclude,
  slotsLeft,
  maxGuests = Infinity,
  guestFee,
  initial = [],
}: {
  members: MemberOption[];
  exclude: string[];
  slotsLeft: number;
  /** Guests that can still be added. */
  maxGuests?: number;
  guestFee: number;
  /** Members already chosen, e.g. the group from Find a game. */
  initial?: MemberOption[];
}) {
  const [picked, setPicked] = useState<MemberOption[]>(initial);
  const [guests, setGuests] = useState<{ name: string; phone: string }[]>([]);
  const [query, setQuery] = useState("");
  const [guestName, setGuestName] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const left = slotsLeft - picked.length - guests.length;

  const q = query.trim().toLowerCase();
  const matches = q
    ? members
        .filter((m) => !exclude.includes(m.id) && !picked.some((p) => p.id === m.id))
        .filter((m) => m.name.toLowerCase().includes(q))
        .slice(0, 6)
    : [];

  return (
    <div className="space-y-3">
      {picked.map((m) => (
        <Row key={m.id} label={m.name} sub="Member" onRemove={() => setPicked(picked.filter((p) => p.id !== m.id))}>
          <input type="hidden" name="memberId" value={m.id} />
        </Row>
      ))}
      {guests.map((g, i) => (
        <Row
          key={i}
          label={g.name}
          sub={(guestFee ? `Guest · ₹${guestFee.toLocaleString("en-IN")} + GST on your bill` : "Guest") + (g.phone ? ` · ${g.phone}` : "")}
          onRemove={() => setGuests(guests.filter((_, j) => j !== i))}
        >
          <input type="hidden" name="guest" value={g.name} />
          <input type="hidden" name="guestPhone" value={g.phone} />
        </Row>
      ))}

      {/* A guest name typed without tapping Add still joins the booking, so it is never lost. */}
      {left > 0 && guests.length < maxGuests && guestName.trim() && (
        <>
          <input type="hidden" name="guest" value={guestName.trim()} />
          <input type="hidden" name="guestPhone" value={guestPhone.replace(/\D/g, "").slice(-10)} />
        </>
      )}
      {left > 0 && (
        <div className="card space-y-3 p-3">
          <div>
            <label className="label" htmlFor="member-search">Add a member</label>
            <input
              id="member-search"
              className="input"
              placeholder="Type a name"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoComplete="off"
            />
            {matches.length > 0 && (
              <ul className="mt-1 divide-y rounded-lg border border-neutral-200">
                {matches.map((m) => (
                  <li key={m.id}>
                    <button
                      type="button"
                      className="w-full px-3 py-2 text-left hover:bg-neutral-50"
                      onClick={() => {
                        setPicked([...picked, m]);
                        setQuery("");
                      }}
                    >
                      {m.name} <span className="text-xs text-neutral-500">{m.category}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {guests.length < maxGuests && (
          <div>
            <label className="label" htmlFor="guest-name">Add a guest</label>
            <div className="flex gap-2">
              <input
                id="guest-name"
                className="input"
                placeholder="Guest's name"
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
              />
              <button
                type="button"
                className="btn-quiet"
                disabled={!guestName.trim()}
                onClick={() => {
                  setGuests([...guests, { name: guestName.trim(), phone: guestPhone.replace(/\D/g, "").slice(-10) }]);
                  setGuestName("");
                  setGuestPhone("");
                }}
              >
                Add
              </button>
            </div>
            <input
              aria-label="Guest's mobile (optional)"
              className="input mt-2"
              inputMode="tel"
              placeholder="Guest's mobile (optional)"
              value={guestPhone}
              onChange={(e) => setGuestPhone(e.target.value)}
            />
          </div>
          )}
          {slotsLeft <= 8 && <p className="text-xs text-neutral-500">{left} more {left === 1 ? "player" : "players"} can join.</p>}
        </div>
      )}
    </div>
  );
}

function Row({
  label,
  sub,
  onRemove,
  children,
}: {
  label: string;
  sub: string;
  onRemove: () => void;
  children?: React.ReactNode;
}) {
  return (
    <div className="card flex items-center justify-between p-3">
      <div>
        <div className="font-medium">{label}</div>
        <div className="text-xs text-neutral-500">{sub}</div>
      </div>
      <button type="button" onClick={onRemove} className="text-sm text-red-600">Remove</button>
      {children}
    </div>
  );
}
