"use client";

import Link from "@/components/ui/Link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { playOrder, startChoices, startsStraight, type Person } from "@/lib/play";
import { startGroup } from "@/lib/play-actions";
import { saveGuestHandicap } from "@/lib/guest-actions";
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
  handicap,
  guestPlayer = false,
  saved = false,
  bagSet = false,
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
  /** The player's club handicap, and Handicap Index if they have one (shown for information). */
  handicap: { club: number | null; index: number | null };
  /** A guest from another club: plays alone on their card, types their own club handicap. */
  guestPlayer?: boolean;
  /** Just finished a round (guests come back here). */
  saved?: boolean;
  /** A guest has set up a (temporary) My bag: the hole screen suggests clubs. */
  bagSet?: boolean;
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
  const [adding, setAdding] = useState(false);
  const [editHcp, setEditHcp] = useState(false);
  // Keep the starting hole one of the choices when 9/18 changes.
  const choiceKey = choices.join(",");
  useEffect(() => {
    const list = choiceKey.split(",").map(Number);
    if (!list.includes(start)) setStart(list[0]);
  }, [choiceKey, start]);

  if (active && !fresh)
    return (
      <div className="space-y-3" data-testid="resume">
        <h1>Play</h1>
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
  const at = Math.max(0, choices.indexOf(start));
  const step = (by: number) => setStart(choices[(at + by + choices.length) % choices.length]);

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

  // One phone screen, no scrolling: tees, holes, starting hole, who you're with, handicap, Start.
  return (
    <div className="space-y-3" data-testid="play-setup">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-[1.75rem]">Play</h1>
        {!editHcp && <HandicapLine handicap={handicap} editable={guestPlayer} onEdit={() => setEditHcp(true)} />}
      </div>
      {guestPlayer && (
        <Link href={`/${slug}/bag`} className="flex min-h-12 items-center justify-between rounded-[var(--radius-chip)] border border-line-strong px-3.5 text-[15px]" data-testid="guest-bag">
          <span>{bagSet ? "My bag set" : "Typical bag for your handicap"}</span>
          <span className="text-sm font-medium text-brand">{bagSet ? "Change" : "Set up"}</span>
        </Link>
      )}
      {editHcp && <HandicapForm slug={slug} handicap={handicap} onDone={() => setEditHcp(false)} />}
      {saved && <p className="note-ok py-2 text-sm font-medium">Round saved. Casual round: it doesn&apos;t count for handicaps.</p>}
      {compToday && comp && (
        <p className="note-ok py-2 text-sm font-medium" data-testid="comp-note">{compToday}: competition round.</p>
      )}
      {booking && !compToday && <p className="note-ok py-2 text-sm font-medium">Filled in from your {booking.time} booking.</p>}
      <Row label="Tees">
        {tees.map((t) => (
          <TeeChip key={t.id} name={t.name} on={tee === t.id} onClick={() => setTee(t.id)} />
        ))}
      </Row>
      <Row label="Holes">
        {(
          [
            ["18", "18"],
            ["front", "Front 9"],
            ["back", "Back 9"],
          ] as const
        ).map(([v, l]) => (
          <Chip key={v} on={mode === v} onClick={() => setMode(v)}>{l}</Chip>
        ))}
      </Row>
      <div>
        <span className="label">Start hole</span>
        <div className="flex items-center gap-2" data-testid="start-holes">
          <StepButton label="Earlier hole" onClick={() => step(-1)}>−</StepButton>
          <output className="flex min-h-12 flex-1 items-center justify-center rounded-[var(--radius-chip)] bg-sunken text-2xl font-bold tabular-nums" aria-live="polite" data-testid="start-hole">
            Hole {start}
          </output>
          <StepButton label="Later hole" onClick={() => step(1)}>+</StepButton>
        </div>
        {holes === 18 && start !== 1 && (
          <p className="mt-1 text-sm text-muted" data-testid="start-order">
            {orderText(playOrder({ holes, nine, start, straight: startsStraight(start, startTees, comp) }))}
          </p>
        )}
      </div>
      {compToday && holes === 18 && (
        <Row label="Round">
          <Chip on={!comp} onClick={() => setComp(false)}>Normal</Chip>
          <Chip on={comp} onClick={() => setComp(true)}>Competition</Chip>
        </Row>
      )}
      {!guestPlayer && (
        <div>
          <span className="label">Playing with</span>
          <ul className="flex flex-wrap items-center gap-2.5" data-testid="faces">
            {group.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => setGroup(group.filter((g) => g.id !== p.id))}
                  aria-label={`Remove ${p.name}`}
                  title={p.name}
                  className={`relative flex size-12 items-center justify-center rounded-full text-sm font-semibold ${p.guest ? "bg-sunken text-muted" : "bg-brand-tint text-brand-dark"}`}
                >
                  {initials(p.name)}
                  <span className="absolute -top-1 -right-1 flex size-5 items-center justify-center rounded-full bg-white text-xs text-muted shadow" aria-hidden>×</span>
                </button>
              </li>
            ))}
            {group.length < 7 && (
              <li>
                <button
                  type="button"
                  onClick={() => setAdding(true)}
                  aria-label="Add a player"
                  data-testid="add-face"
                  className="flex size-12 items-center justify-center rounded-full border-2 border-dashed border-line-strong text-2xl text-muted active:bg-sunken"
                >
                  +
                </button>
              </li>
            )}
            {!group.length && <li className="text-sm text-muted">Add your partners, or play alone</li>}
          </ul>
        </div>
      )}

      {error && <p className="text-sm text-red-700">{error}</p>}
      <div className="sticky bottom-[calc(var(--nav-h)+env(safe-area-inset-bottom)+0.5rem)] z-10 md:bottom-4">
        <button type="button" className="btn min-h-14 w-full text-lg shadow-[var(--shadow-raised)]" onClick={begin} disabled={!tee || busy} data-testid="start-round-btn">
          {busy ? "Starting…" : "Start round"}
        </button>
      </div>
      {!mapped.includes(start) && mapped.length > 0 && (
        <p className="-mt-2 text-center text-xs text-muted">Hole {start} has no map yet; you can still keep score there.</p>
      )}

      {adding && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/45" onClick={() => setAdding(false)} role="dialog" aria-modal="true">
          <div
            className="relative w-full max-w-lg rounded-t-[1.75rem] bg-white px-5 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
            data-testid="add-sheet"
          >
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-line-strong" aria-hidden />
            <button type="button" aria-label="Close" className="absolute top-3 right-3 flex size-10 items-center justify-center rounded-full bg-sunken text-xl text-muted" onClick={() => setAdding(false)}>
              ×
            </button>
            <h2 className="text-lg font-semibold">Add a player</h2>
            <input
              className="input mt-3"
              placeholder="Member's name"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Member's name"
              autoFocus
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
                        setAdding(false);
                      }}
                    >
                      {m.name}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-3 flex gap-2">
              <input className="input" placeholder="Or a guest's name" value={guest} onChange={(e) => setGuest(e.target.value)} aria-label="Guest name" />
              <button
                type="button"
                className="btn-quiet shrink-0"
                disabled={!guest.trim()}
                onClick={() => {
                  setGroup([...group, { id: `guest-${Date.now()}`, name: guest.trim(), guest: true }]);
                  setGuest("");
                  setAdding(false);
                }}
              >
                Add guest
              </button>
            </div>
            <p className="mt-3 text-xs text-muted">Anyone in the group can keep the score; everyone sees the same card.</p>
          </div>
        </div>
      )}
    </div>
  );
}

/** "Club handicap 14.2 · Index 12.3", beside the title. Guests type their own: tap to change. */
function HandicapLine({ handicap, editable, onEdit }: { handicap: { club: number | null; index: number | null }; editable: boolean; onEdit: () => void }) {
  const text = (
    <span className="block text-right leading-tight">
      <span className="block text-[15px] text-ink-soft">
        Club handicap <b className="text-lg text-ink">{handicap.club == null ? "–" : fmt(handicap.club)}</b>
      </span>
      {handicap.index != null && <span className="block text-xs text-muted">Handicap Index {fmt(handicap.index)}</span>}
    </span>
  );
  if (!editable) return <p className="tabular-nums" data-testid="hcp-line">{text}</p>;
  return (
    <button type="button" onClick={onEdit} className="flex min-h-12 items-center gap-2 rounded-[var(--radius-chip)] border border-line-strong px-3 tabular-nums" data-testid="hcp-line">
      {handicap.club == null ? <span className="text-[15px] font-medium text-brand">Add club handicap</span> : text}
      <span className="text-brand" aria-label="Change">✎</span>
    </button>
  );
}

/** A guest types their club handicap, and their Handicap Index if they have one. */
function HandicapForm({ slug, handicap, onDone }: { slug: string; handicap: { club: number | null; index: number | null }; onDone: () => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <form
      className="card space-y-2 p-3"
      data-testid="hcp-form"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        setBusy(true);
        const r = await saveGuestHandicap(slug, String(f.get("club") ?? ""), String(f.get("index") ?? "")).catch(() => ({ error: "No signal. Try again." }));
        setBusy(false);
        if (r.error) return setErr(r.error);
        onDone();
        router.refresh();
      }}
    >
      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className="label">Club handicap</span>
          <input name="club" inputMode="decimal" defaultValue={handicap.club == null ? "" : fmt(handicap.club)} className="input num text-lg" autoFocus />
        </label>
        <label className="block">
          <span className="label">Handicap Index</span>
          <input name="index" inputMode="decimal" defaultValue={handicap.index == null ? "" : fmt(handicap.index)} placeholder="If you have one" className="input num text-lg" />
        </label>
      </div>
      {err && <p className="text-sm text-red-700">{err}</p>}
      <button className="btn w-full" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
    </form>
  );
}

const fmt = (n: number) => (n < 0 ? `+${(-n).toFixed(1)}` : Number.isInteger(n) ? String(n) : n.toFixed(1));

function StepButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className="flex size-12 shrink-0 items-center justify-center rounded-full border border-line-strong bg-white text-3xl font-medium text-ink active:bg-sunken">
      {children}
    </button>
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

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <span className="label">{label}</span>
      <div className="flex gap-2">{children}</div>
    </div>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className="chip min-h-11 flex-1 text-base"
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
      className={`min-h-11 flex-1 rounded-[var(--radius-chip)] border-2 px-3 text-base font-semibold transition-shadow ${on ? "shadow-sm" : ""}`}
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
