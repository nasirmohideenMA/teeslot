"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { playOrder, running, startChoices, type Person, type PlayCard, type PlaySetup as Setup } from "@/lib/play";
import { useStoredCard, writeCard } from "./card-store";

type Mode = "18" | "front" | "back";

export default function PlaySetup({
  slug,
  memberId,
  today,
  tees,
  startTees,
  mapped,
  booking,
  partners,
  members,
}: {
  slug: string;
  memberId: string;
  today: string;
  tees: Person[];
  startTees: string[];
  mapped: number[];
  booking: { id: string; time: string; start: number; holes: 9 | 18 } | null;
  partners: Person[];
  members: Person[];
}) {
  const router = useRouter();
  const { key, card, loaded } = useStoredCard(slug, memberId);
  const [fresh, setFresh] = useState(false);
  const [tee, setTee] = useState(tees[0]?.id ?? "");
  const [mode, setMode] = useState<Mode>(booking?.holes === 9 ? (booking.start > 9 ? "back" : "front") : "18");
  const holes = mode === "18" ? 18 : 9;
  const nine = mode === "back" ? 10 : 1;
  const choices = startChoices(startTees, holes, nine);
  const [start, setStart] = useState<number>(booking?.start ?? choices[0]);
  const [group, setGroup] = useState<Person[]>(partners);
  const [query, setQuery] = useState("");
  // Keep the starting hole one of the choices when 9/18 changes.
  const choiceKey = choices.join(",");
  useEffect(() => {
    const list = choiceKey.split(",").map(Number);
    if (!list.includes(start)) setStart(list[0]);
  }, [choiceKey, start]);

  const inPlay = !fresh && card && (card.setup || Object.keys(card.scores).length > 0);
  if (!loaded) return null;
  if (inPlay) {
    const r = running(card, null);
    const order = card.setup ? playOrder(card.setup) : Array.from({ length: 18 }, (_, i) => i + 1);
    const next = order.find((h) => !(card.scores[h] >= 1)) ?? order[order.length - 1];
    return (
      <div className="mt-4 space-y-3" data-testid="resume">
        <p className="text-neutral-600">
          You have a round under way{card.date !== today ? ` from ${card.date}` : ""}: {r.thru} {r.thru === 1 ? "hole" : "holes"} in, {r.strokes} strokes.
        </p>
        <Link href={`/${slug}/course/${next}`} className="btn w-full text-lg">Carry on at hole {next}</Link>
        <button
          type="button"
          className="btn-quiet w-full"
          onClick={() => {
            if (confirm("Throw away the round on this phone and start a new one?")) {
              writeCard(key, null);
              setFresh(true);
            }
          }}
        >
          Start a new round
        </button>
      </div>
    );
  }

  const q = query.trim().toLowerCase();
  const found = q.length < 2 ? [] : members.filter((m) => m.name.toLowerCase().includes(q) && !group.some((g) => g.id === m.id)).slice(0, 6);

  function begin() {
    const setup: Setup = { tee, holes, nine, start, players: group, bookingId: booking?.id };
    const c: PlayCard = { date: today, scores: {}, putts: {}, setup };
    writeCard(key, c);
    const first = playOrder(setup)[0];
    router.push(`/${slug}/course/${first}`);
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
                <span className="truncate">{p.name}</span>
                <button type="button" aria-label={`Remove ${p.name}`} className="px-2 text-xl text-neutral-400" onClick={() => setGroup(group.filter((g) => g.id !== p.id))}>
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
        {group.length < 3 && (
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
          </>
        )}
      </div>

      <button type="button" className="btn w-full text-lg" onClick={begin} disabled={!tee}>
        Start at hole {start}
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

