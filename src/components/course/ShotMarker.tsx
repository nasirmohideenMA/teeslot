"use client";

// Measure shot: tap where you hit, walk to the ball watching the distance grow, tap "At my ball". The shot is saved
// with the suggested club (tap another to change it), and My bag shows the player's average for each club.
// Nothing shows until the player is on the course with live GPS, and nothing changes for a player who never taps it.
import { useEffect, useState } from "react";
import { formatDistance, type BagClub, type LatLng, type Unit } from "@/lib/course";
import { shotMetres, type Fix } from "@/lib/shots";
import { markShot, setShotClub, undoShot } from "@/lib/shot-actions";

/** A shot just measured, shown until the player taps Done (or walks on). */
type Last = { id: string; metres: number; club: string | null; at: LatLng };
/** Kept on the phone so a reload or a locked screen doesn't lose a shot being measured. */
type Saved = { date: string; hole: number | null; start: LatLng | null; club: string | null; last: Last | null };

const key = (slug: string, memberId: string) => `teeslot:measure:${slug}:${memberId}`;
const empty = (date: string): Saved => ({ date, hole: null, start: null, club: null, last: null });

function read(k: string, date: string): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(k) ?? "null") as Saved | null;
    if (s && s.date === date) return { ...empty(date), ...s };
  } catch {}
  return empty(date);
}

/** The shot being measured, and the one just saved. Kept for the day, across holes (a ball can cross onto another). */
export function useMeasure(slug: string, memberId: string, today: string, fix: Fix | null) {
  const k = key(slug, memberId);
  const [s, setS] = useState<Saved>(empty(today));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setS(read(k, today)), [k, today]);
  const save = (next: Saved) => {
    setS(next);
    try {
      localStorage.setItem(k, JSON.stringify(next));
    } catch {}
  };
  // Walking to the ball: from where they hit to here.
  const walked = s.start && fix ? shotMetres(s.start, fix) : null;

  /** "Measure shot": here is where I hit from; the club is the suggested one until they change it. */
  function start(hole: number, club: string | null) {
    if (!fix) return;
    setError(null);
    save({ ...s, hole, start: { lat: fix.lat, lng: fix.lng }, club, last: null });
  }
  function cancel() {
    setError(null);
    save({ ...s, hole: null, start: null, club: null });
  }
  /** "At my ball": the shot is saved by GPS. */
  async function finish() {
    if (!s.start || !fix || busy) return;
    const metres = shotMetres(s.start, fix);
    if (metres == null) {
      setError(fix.accuracy > 30 ? "GPS is weak here. Wait a moment and tap again." : "That's too short for a shot. Walk to your ball first.");
      return;
    }
    setBusy(true);
    setError(null);
    const to = { lat: fix.lat, lng: fix.lng };
    try {
      const r = await markShot(slug, { hole: s.hole ?? 1, to, from: s.start, metres, golfClub: s.club });
      if ("id" in r && r.id) save({ ...s, hole: null, start: null, club: null, last: { id: r.id, metres, club: s.club, at: to } });
      else setError("Couldn't save that shot. Try again.");
    } catch {
      setError("No signal. Try again in a moment.");
    }
    setBusy(false);
  }
  function setClub(club: string) {
    if (!s.last) return;
    save({ ...s, last: { ...s.last, club } });
    setShotClub(slug, s.last.id, club).catch(() => {});
  }
  function undo() {
    if (!s.last) return;
    undoShot(slug, s.last.id).catch(() => {});
    save({ ...s, last: null });
  }
  const done = () => save({ ...s, last: null });
  // The saved shot folds away by itself once the player has walked on (40 m) to play their next one.
  const away = s.last && fix ? (shotMetres(s.last.at, fix) ?? 0) > 40 : false;
  useEffect(() => {
    if (away) done();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [away]);

  return { measuring: s.start != null, from: s.start, club: s.club, last: s.last, walked, busy, error, ready: fix != null, start, cancel, finish, setClub, undo, done };
}

export type Measure = ReturnType<typeof useMeasure>;

/** The "Measure shot" button: on the floating bar, or beside Add score while a round is being scored. */
export function MeasureButton({ m, onStart, wide = false }: { m: Measure; onStart: () => void; wide?: boolean }) {
  return (
    <button
      type="button"
      className={`inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-brand-soft px-4 text-[17px] font-bold text-brand active:bg-brand/15 disabled:opacity-50 ${wide ? "w-full" : ""}`}
      disabled={!m.ready}
      onClick={onStart}
      data-testid="measure-shot"
    >
      <RulerIcon />
      {m.ready ? "Measure shot" : "GPS…"}
    </button>
  );
}

/**
 * While measuring, and just after: one big panel at the bottom of the hole screen (large text, for players
 * without their glasses). Measuring: the distance walked and "At my ball". Saved: the distance and the club, with
 * big club buttons to change it.
 */
export function MeasurePanel({ m, bag, unit }: { m: Measure; bag: BagClub[]; unit: Unit }) {
  if (!m.measuring && !m.last) return null;
  const clubs = bag.filter((c) => c.inBag && c.name !== "Putter");
  return (
    <div className="absolute inset-x-0 bottom-0 z-40 px-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)]" data-testid="measure-panel">
      <div className="mx-auto max-w-2xl rounded-[var(--radius-card)] bg-white p-4 shadow-[var(--shadow-raised)]">
        {m.measuring ? (
          <>
            <p className="text-center text-base font-semibold text-muted">Walk to your ball</p>
            <p className="num text-center text-[4.5rem] leading-none font-extrabold text-ink" data-testid="measure-distance">
              {m.walked != null ? formatDistance(m.walked, unit) : `0 ${unit}`}
            </p>
            {m.club && <p className="mt-1 text-center text-lg font-semibold text-brand">{m.club}</p>}
            {m.error && (
              <p className="note-warn mt-2 text-base" role="alert">
                {m.error}
              </p>
            )}
            <button type="button" className="btn mt-3 min-h-16 w-full rounded-xl text-xl" disabled={m.busy} onClick={m.finish} data-testid="at-my-ball">
              {m.busy ? "Saving…" : "At my ball"}
            </button>
            <button type="button" className="mt-1 min-h-12 w-full text-base font-medium text-muted" onClick={m.cancel}>
              Cancel
            </button>
          </>
        ) : (
          m.last && (
            <>
              <p className="text-center text-base font-semibold text-muted">Shot saved</p>
              <p className="num text-center text-[3.5rem] leading-none font-extrabold text-ink" data-testid="measure-saved">
                {formatDistance(m.last.metres, unit)}
              </p>
              <p className="mt-3 mb-1.5 text-center text-base text-muted">Club (tap to change)</p>
              <div className="grid max-h-48 grid-cols-3 gap-2 overflow-y-auto" data-testid="measure-clubs">
                {clubs.map((c) => (
                  <button
                    key={c.name}
                    type="button"
                    aria-pressed={m.last!.club === c.name}
                    onClick={() => m.setClub(c.name)}
                    className={`min-h-14 rounded-xl border-2 px-1 text-[17px] leading-tight font-bold ${
                      m.last!.club === c.name ? "border-brand bg-brand text-white" : "border-line bg-white text-ink"
                    }`}
                  >
                    {c.name}
                  </button>
                ))}
              </div>
              <div className="mt-3 flex gap-2">
                <button type="button" className="min-h-14 px-4 text-base font-medium text-muted" onClick={m.undo} data-testid="measure-undo">
                  Delete
                </button>
                <button type="button" className="btn min-h-14 flex-1 rounded-xl text-xl" onClick={m.done} data-testid="measure-done">
                  Done
                </button>
              </div>
            </>
          )
        )}
      </div>
    </div>
  );
}

function RulerIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="5.5" cy="18.5" r="2" />
      <circle cx="18.5" cy="5.5" r="2" fill="currentColor" />
      <path d="M7 17 17 7" strokeDasharray="2.5 2.5" />
    </svg>
  );
}
