"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { startChoices, type Person } from "@/lib/play";
import { startGroup } from "@/lib/play-actions";

type Player = Person & { guest?: boolean };

type Mode = "18" | "front" | "back";

export default function PlaySetup({
  slug,
  active,
  tees,
  startTees,
  mapped,
  booking,
  partners,
  members,
}: {
  slug: string;
  active: { next: number; thru: number; strokes: number } | null;
  tees: Person[];
  startTees: string[];
  mapped: number[];
  booking: { id: string; time: string; start: number; holes: 9 | 18 } | null;
  partners: Person[];
  members: Person[];
}) {
  const router = useRouter();
  const [fresh, setFresh] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [guest, setGuest] = useState("");
  const [tee, setTee] = useState(tees[0]?.id ?? "");
  const [mode, setMode] = useState<Mode>(booking?.holes === 9 ? (booking.start > 9 ? "back" : "front") : "18");
  const holes = mode === "18" ? 18 : 9;
  const nine = mode === "back" ? 10 : 1;
  const choices = startChoices(startTees, holes, nine);
  const [start, setStart] = useState<number>(booking?.start ?? choices[0]);
  const [group, setGroup] = useState<Player[]>(partners);
  const [query, setQuery] = useState("");
  // Keep the starting hole one of the choices when 9/18 changes.
  const choiceKey = choices.join(",");
  useEffect(() => {
    const list = choiceKey.split(",").map(Number);
    if (!list.includes(start)) setStart(list[0]);
  }, [choiceKey, start]);

  if (active && !fresh)
    return (
      <div className="mt-4 space-y-3" data-testid="resume">
        <p className="text-neutral-600">
          Your group has a round under way{active.thru ? `: ${active.thru} ${active.thru === 1 ? "hole" : "holes"} in` : ""}.
        </p>
        <Link href={`/${slug}/course/${active.next}`} className="btn w-full text-lg">Carry on at hole {active.next}</Link>
        <button type="button" className="btn-quiet w-full" onClick={() => setFresh(true)}>
          Start a new round instead
        </button>
      </div>
    );

  const q = query.trim().toLowerCase();
  const found = q.length < 2 ? [] : members.filter((m) => m.name.toLowerCase().includes(q) && !group.some((g) => g.id === m.id)).slice(0, 6);

  async function begin() {
    setBusy(true);
    setError(null);
    const r = await startGroup(slug, {
      tee,
      holes,
      nine,
      start,
      bookingId: booking?.id,
      players: group.map((p) => (p.guest ? { guestName: p.name } : { memberId: p.id })),
    }).catch(() => ({ error: "No signal. Try again in a moment." }) as { id?: string; error?: string });
    if (r.error || !r.id) {
      setBusy(false);
      return setError(r.error ?? "Couldn't start the round.");
    }
    router.push(`/${slug}/course/${start}`);
  }

  return (
    <div className="mt-4 space-y-5" data-testid="play-setup">
      {booking && (
        <p className="rounded-xl bg-brand-soft p-3 text-sm text-brand">
          Filled in from your {booking.time} booking today.
        </p>
      )}
      <Choice label="Tees">
        {tees.map((t) => (
          <Chip key={t.id} on={tee === t.id} onClick={() => setTee(t.id)}>{t.name}</Chip>
        ))}
      </Choice>
      <Choice label="Holes">
        {(
          [
            ["18", "18 holes"],
            ["front", "Front 9"],
            ["back", "Back 9"],
          ] as const
        ).map(([v, l]) => (
          <Chip key={v} on={mode === v} onClick={() => setMode(v)}>{l}</Chip>
        ))}
      </Choice>
      <Choice label="Starting hole">
        {choices.map((h) => (
          <Chip key={h} on={start === h} onClick={() => setStart(h)}>Hole {h}</Chip>
        ))}
      </Choice>

      <div>
        <span className="label">Playing with</span>
        {group.length > 0 && (
          <ul className="list mb-2">
            {group.map((p) => (
              <li key={p.id} className="row justify-between">
                <span className="truncate">
                  {p.name}
                  {p.guest && <span className="text-xs text-muted"> · guest</span>}
                </span>
                <button type="button" aria-label={`Remove ${p.name}`} className="px-2 text-xl text-neutral-400" onClick={() => setGroup(group.filter((g) => g.id !== p.id))}>
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
        {group.length < 7 && (
          <>
            <input
              className="input"
              placeholder={group.length ? "Add another player" : "Type a name to add a player"}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Add a player"
            />
            {found.length > 0 && (
              <ul className="list mt-1">
                {found.map((m) => (
                  <li key={m.id}>
                    <button
                      type="button"
                      className="row"
                      onClick={() => {
                        setGroup([...group, m]);
                        setQuery("");
                      }}
                    >
                      {m.name}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-2 flex gap-2">
              <input
                className="input"
                placeholder="Or a guest's name"
                value={guest}
                onChange={(e) => setGuest(e.target.value)}
                aria-label="Guest name"
              />
              <button
                type="button"
                className="btn-quiet shrink-0"
                disabled={!guest.trim()}
                onClick={() => {
                  setGroup([...group, { id: `guest-${Date.now()}`, name: guest.trim(), guest: true }]);
                  setGuest("");
                }}
              >
                Add guest
              </button>
            </div>
          </>
        )}
        <p className="mt-2 text-xs text-muted">Anyone in the group can keep the score; everyone sees the same card.</p>
      </div>

      {error && <p className="text-sm text-red-700">{error}</p>}
      <button type="button" className="btn w-full text-lg" onClick={begin} disabled={!tee || busy}>
        {busy ? "Starting…" : `Start at hole ${start}`}
      </button>
      {!mapped.includes(start) && mapped.length > 0 && (
        <p className="text-center text-xs text-muted">Hole {start} has no map yet; you can still keep your score there.</p>
      )}
    </div>
  );
}

function Choice({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <span className="label">{label}</span>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`min-h-11 flex-1 rounded-xl border px-3 text-sm font-medium ${on ? "border-brand bg-brand text-white" : "border-line bg-white"}`}
    >
      {children}
    </button>
  );
}

