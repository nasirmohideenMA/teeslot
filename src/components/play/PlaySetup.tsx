"use client";

import Link from "@/components/ui/Link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { playOrder, startChoices, startsStraight, type Person } from "@/lib/play";
import { startGroup } from "@/lib/play-actions";
import { usePause } from "@/lib/pause";
import PauseExit from "./PauseExit";

type Player = Person & { guest?: boolean };

type Mode = "18" | "front" | "back";

export default function PlaySetup({
  slug,
  active,
  tees,
  startTees,
  competition: compToday,
  mapped,
  booking,
  partners,
  members,
}: {
  slug: string;
  active: { next: number; thru: number; strokes: number; groupId: string } | null;
  tees: Person[];
  startTees: string[];
  /** Today's competition the member is entered in, if any: the round starts as a competition round. */
  competition: string | null;
  mapped: number[];
  booking: { id: string; time: string; start: number; holes: 9 | 18 } | null;
  partners: Person[];
  members: Person[];
}) {
  const router = useRouter();
  const [fresh, setFresh] = useState(false);
  const { paused, resume } = usePause(active?.groupId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [guest, setGuest] = useState("");
  const [tee, setTee] = useState(tees[0]?.id ?? "");
  const [mode, setMode] = useState<Mode>(booking?.holes === 9 ? (booking.start > 9 ? "back" : "front") : "18");
  const holes = mode === "18" ? 18 : 9;
  const nine = mode === "back" ? 10 : 1;
  const choices = startChoices(holes, nine);
  const [comp, setComp] = useState(!!compToday);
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
      <div className="mt-5 space-y-3" data-testid="resume">
        <div className="card-hero p-6 text-center">
          <p className="eyebrow text-white/70">{paused ? "Round paused" : "Next up"}</p>
          <p className="mt-1 text-5xl font-bold tracking-tight">Hole {active.next}</p>
          <p className="mt-2 text-sm text-white/80">
            {paused
              ? "GPS and the round clock are off on this phone."
              : `Your group has a round under way${active.thru ? `: ${active.thru} ${active.thru === 1 ? "hole" : "holes"} in` : ""}.`}
          </p>
        </div>
        {paused ? (
          <Link href={`/${slug}/course/${active.next}`} className="btn min-h-14 w-full text-lg" onClick={resume} data-testid="resume-round">
            Resume at hole {active.next}
          </Link>
        ) : (
          <>
            <Link href={`/${slug}/course/${active.next}`} className="btn min-h-14 w-full text-lg">Carry on at hole {active.next}</Link>
            <PauseExit slug={slug} groupId={active.groupId} />
          </>
        )}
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
      competition: holes === 18 && comp,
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
    <div className="mt-5 space-y-6" data-testid="play-setup">
      {compToday && comp && (
        <p className="note-ok font-medium" data-testid="comp-note">{compToday}: competition round.</p>
      )}
      {booking && (
        <p className="note-ok font-medium">
          Filled in from your {booking.time} booking today.
        </p>
      )}
      <Choice label="Tees">
        {tees.map((t) => (
          <TeeChip key={t.id} name={t.name} on={tee === t.id} onClick={() => setTee(t.id)} />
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
      {mode === "18" && (
        <Choice label="Round">
          <Chip on={!comp} onClick={() => setComp(false)}>Normal</Chip>
          <Chip on={comp} onClick={() => setComp(true)}>Competition</Chip>
        </Choice>
      )}
      <div>
        <span className="label">Starting hole</span>
        <div className={`grid gap-2 ${choices.length > 9 ? "grid-cols-6" : "grid-cols-5"}`} data-testid="start-holes">
          {choices.map((h) => (
            <button
              key={h}
              type="button"
              aria-pressed={start === h}
              aria-label={`Hole ${h}`}
              onClick={() => setStart(h)}
              className="chip min-h-14 px-0 text-xl font-semibold tabular-nums"
            >
              {h}
            </button>
          ))}
        </div>
        {holes === 18 && start !== 1 && (
          <p className="mt-2 text-sm text-muted" data-testid="start-order">
            {orderText(playOrder({ holes, nine, start, straight: startsStraight(start, startTees, comp) }))}
          </p>
        )}
      </div>

      <div>
        <span className="label">Playing with</span>
        {group.length > 0 && (
          <ul className="list mb-2">
            {group.map((p) => (
              <li key={p.id} className="row justify-between py-2">
                <span className="flex min-w-0 items-center gap-3">
                  <span
                    className={`flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${p.guest ? "bg-sunken text-muted" : "bg-brand-tint text-brand-dark"}`}
                    aria-hidden
                  >
                    {initials(p.name)}
                  </span>
                  <span className="truncate font-medium">
                    {p.name}
                    {p.guest && <span className="text-xs font-normal text-muted"> · guest</span>}
                  </span>
                </span>
                <button
                  type="button"
                  aria-label={`Remove ${p.name}`}
                  className="flex size-10 shrink-0 items-center justify-center rounded-full text-xl text-faint active:bg-sunken"
                  onClick={() => setGroup(group.filter((g) => g.id !== p.id))}
                >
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
              <ul className="list mt-1 shadow-sm">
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
      <button type="button" className="btn min-h-14 w-full text-lg" onClick={begin} disabled={!tee || busy}>
        {busy ? "Starting…" : `Start at hole ${start}`}
      </button>
      {!mapped.includes(start) && mapped.length > 0 && (
        <p className="text-center text-xs text-muted">Hole {start} has no map yet; you can still keep your score there.</p>
      )}
    </div>
  );
}

/** "Plays 7 to 18, then 1 to 6" for the order a start gives. */
function orderText(order: number[]) {
  const runs: [number, number][] = [];
  for (const h of order) {
    const last = runs[runs.length - 1];
    if (last && h === last[1] + 1) last[1] = h;
    else runs.push([h, h]);
  }
  const part = ([a, b]: [number, number]) => (a === b ? `${a}` : b === a + 1 ? `${a}, ${b}` : `${a} to ${b}`);
  return `Plays ${runs.map(part).join(", then ")}`;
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
      className="chip min-h-12 flex-1 text-[15px]"
    >
      {children}
    </button>
  );
}


// Pastel colours for tee names; the chosen tee gets a strong border and a tick.
const TEE_COLOURS: Record<string, { bg: string; ink: string; edge: string }> = {
  blue: { bg: "#dbeafe", ink: "#1e3a8a", edge: "#3b82f6" },
  red: { bg: "#fee2e2", ink: "#7f1d1d", edge: "#ef4444" },
  white: { bg: "#ffffff", ink: "#1c1f1d", edge: "#737373" },
  yellow: { bg: "#fef9c3", ink: "#713f12", edge: "#eab308" },
  gold: { bg: "#fef3c7", ink: "#78350f", edge: "#d97706" },
  black: { bg: "#e5e5e5", ink: "#171717", edge: "#171717" },
  green: { bg: "#dcfce7", ink: "#14532d", edge: "#22c55e" },
};

function TeeChip({ name, on, onClick }: { name: string; on: boolean; onClick: () => void }) {
  const c = TEE_COLOURS[name.trim().toLowerCase().split(" ")[0]] ?? TEE_COLOURS.green;
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`min-h-12 flex-1 rounded-[var(--radius-chip)] border-2 px-3 text-[15px] font-semibold transition-shadow ${on ? "shadow-sm" : ""}`}
      style={{ background: c.bg, color: c.ink, borderColor: on ? c.edge : "transparent", opacity: on ? 1 : 0.7 }}
    >
      {on && <span aria-hidden>✓ </span>}
      {name}
    </button>
  );
}

const initials = (name: string) =>
  name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");
