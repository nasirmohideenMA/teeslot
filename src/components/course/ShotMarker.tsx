"use client";

// Optional one-tap shot marking. Nothing shows until the player is on the course with live GPS,
// and nothing changes for a player who never taps it.
import { useEffect, useState } from "react";
import { formatDistance, type BagClub, type HoleMap, type LatLng, type Unit } from "@/lib/course";
import { atTee, shotMetres, type Fix } from "@/lib/shots";
import { markShot, setShotClub, undoShot } from "@/lib/shot-actions";

export type Mark = { id: string; at: LatLng; metres: number | null; club: string | null };
type Saved = { date: string; hole: number; tee: LatLng | null; marks: Mark[] };

const key = (slug: string, memberId: string) => `teeslot:shots:${slug}:${memberId}`;

function read(k: string, date: string, hole: number): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(k) ?? "null") as Saved | null;
    if (s && s.date === date && s.hole === hole && Array.isArray(s.marks)) return s;
  } catch {}
  return { date, hole, tee: null, marks: [] };
}

/** This hole's marks, kept on the phone so a reload doesn't lose them. */
export function useShots(slug: string, memberId: string, hole: HoleMap, today: string, fix: Fix | null) {
  const k = key(slug, memberId);
  const [kept, setS] = useState<Saved>({ date: today, hole: hole.hole, tee: null, marks: [] });
  // Just after moving to another hole, the last hole's marks must not show (or be saved) on this one.
  const s: Saved = kept.hole === hole.hole && kept.date === today ? kept : { date: today, hole: hole.hole, tee: null, marks: [] };
  const [busy, setBusy] = useState(false);

  useEffect(() => setS(read(k, today, hole.hole)), [k, today, hole.hole]);
  const save = (next: Saved) => {
    setS(next);
    try {
      localStorage.setItem(k, JSON.stringify(next));
    } catch {}
  };

  // While the player stands on a tee (before their first mark), remember the spot they hit from.
  const onTee = s.marks.length === 0 && atTee(hole, fix);
  useEffect(() => {
    if (onTee && fix) save({ ...s, tee: { lat: fix.lat, lng: fix.lng } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onTee, fix?.lat, fix?.lng]);

  const last = s.marks[s.marks.length - 1];
  const from = last?.at ?? s.tee;

  async function mark() {
    if (!fix || busy) return;
    setBusy(true);
    const to = { lat: fix.lat, lng: fix.lng };
    const metres = shotMetres(from, fix);
    try {
      const r = await markShot(slug, { hole: hole.hole, to, from, metres });
      if (r.id) save({ ...s, marks: [...s.marks, { id: r.id, at: to, metres, club: null }] });
    } catch {}
    setBusy(false);
  }
  function setClub(club: string | null) {
    if (!last) return;
    save({ ...s, marks: s.marks.map((m) => (m.id === last.id ? { ...m, club } : m)) });
    setShotClub(slug, last.id, club).catch(() => {});
  }
  function undo() {
    if (!last) return;
    save({ ...s, marks: s.marks.slice(0, -1) });
    undoShot(slug, last.id).catch(() => {});
  }
  return { marks: s.marks, tee: s.tee, last, from, busy, ready: fix != null, mark, setClub, undo };
}

/** The small bar under the map: a quiet "Mark ball" button, then the shot just marked with an optional club. */
export function ShotBar({
  shots,
  bag,
  unit,
  here = null,
}: {
  shots: ReturnType<typeof useShots>;
  bag: BagClub[];
  unit: Unit;
  /** Where the player stands now (live GPS): shows how far the last shot went before they mark it. */
  here?: Fix | null;
}) {
  const { marks, last, busy, ready, mark, setClub, undo, from } = shots;
  // Walking to the ball: the distance from where they last hit (tee or last mark) to here.
  const walked = here && from ? shotMetres(from, here) : null;
  const clubs = bag.filter((c) => c.inBag && c.name !== "Putter");
  return (
    <div className="border-b border-line bg-white px-4 py-2.5 text-sm" data-testid="shot-bar">
      <div className="flex items-center justify-between gap-2">
        <span className="text-muted" data-testid="shot-info">
          {walked != null ? (
            <>
              Last shot <strong className="text-base text-ink">{formatDistance(walked, unit)}</strong>
            </>
          ) : last ? (
            <>
              Shot {marks.length}
              {last.metres != null ? (
                <>
                  {" "}· <strong className="text-base text-ink">{formatDistance(last.metres, unit)}</strong>
                </>
              ) : (
                " marked"
              )}
            </>
          ) : (
            "At your ball?"
          )}
        </span>
        <span className="flex items-center gap-2">
          {last && (
            <button type="button" className="min-h-11 px-2 font-medium text-muted" onClick={undo}>
              Undo
            </button>
          )}
          <button
            type="button"
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-brand-soft px-4 font-semibold text-brand active:bg-brand/15 disabled:opacity-50"
            disabled={busy || !ready}
            onClick={mark}
            data-testid="mark-shot"
          >
            <span className="size-2.5 rounded-full border-2 border-current" aria-hidden />
            {busy ? "Marking…" : ready ? "Mark ball" : "Waiting for GPS…"}
          </button>
        </span>
      </div>
      {last && last.metres != null && (
        <div className="-mx-4 mt-2 flex gap-1.5 overflow-x-auto px-4 pb-1" data-testid="shot-clubs" aria-label="Club for that shot (optional)">
          {clubs.map((c) => (
            <button
              key={c.name}
              type="button"
              aria-pressed={last.club === c.name}
              onClick={() => setClub(last.club === c.name ? null : c.name)}
              className={`min-h-9 flex-none whitespace-nowrap rounded-full border px-3.5 text-[13px] font-medium ${
                last.club === c.name ? "border-brand bg-brand text-white" : "border-line bg-white text-ink"
              }`}
            >
              {c.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * The Mark ball button for the hole screen's score bar (beside Add score), so the two share one row. Under the
 * words: how far the last shot went while walking to the ball, or the last marked shot.
 */
export function ShotButton({ shots, unit, here = null }: { shots: ReturnType<typeof useShots>; unit: Unit; here?: Fix | null }) {
  const { marks, last, busy, ready, mark, from } = shots;
  const walked = here && from ? shotMetres(from, here) : null;
  const sub =
    walked != null ? `Last ${formatDistance(walked, unit)}` : last ? `Shot ${marks.length}${last.metres != null ? ` · ${formatDistance(last.metres, unit)}` : ""}` : null;
  return (
    <button
      type="button"
      className="inline-flex min-h-12 shrink-0 flex-col items-center justify-center rounded-xl bg-brand-soft px-3.5 leading-tight font-semibold text-brand active:bg-brand/15 disabled:opacity-50"
      disabled={busy || !ready}
      onClick={mark}
      data-testid="mark-shot"
    >
      <span className="flex items-center gap-1.5 text-[15px]">
        <span className="size-2.5 rounded-full border-2 border-current" aria-hidden />
        {busy ? "Marking…" : ready ? "Mark ball" : "GPS…"}
      </span>
      {sub && (
        <span className="text-[13px] font-bold text-ink tabular-nums" data-testid="shot-info">
          {sub}
        </span>
      )}
    </button>
  );
}

/**
 * Right after a ball is marked: which club it was (optional), and Undo. Folds away once a club is picked or the
 * player has walked on (30 m), so the bottom of the map stays clear.
 */
export function ShotClubs({ shots, bag, here = null }: { shots: ReturnType<typeof useShots>; bag: BagClub[]; here?: Fix | null }) {
  const { last, setClub, undo, from } = shots;
  if (!last || last.metres == null || last.club) return null;
  if (here && from && (shotMetres(from, here) ?? 0) > 30) return null;
  const clubs = bag.filter((c) => c.inBag && c.name !== "Putter");
  return (
    <div className="flex items-center gap-1.5 bg-white/90 px-2 py-1.5 backdrop-blur-xl" data-testid="shot-clubs" aria-label="Club for that shot (optional)">
      <button type="button" className="min-h-9 flex-none px-2 text-[13px] font-medium text-muted" onClick={undo}>
        Undo
      </button>
      <div className="flex gap-1.5 overflow-x-auto">
        {clubs.map((c) => (
          <button
            key={c.name}
            type="button"
            aria-pressed={last.club === c.name}
            onClick={() => setClub(last.club === c.name ? null : c.name)}
            className={`min-h-9 flex-none whitespace-nowrap rounded-full border px-3.5 text-[13px] font-medium ${
              last.club === c.name ? "border-brand bg-brand text-white" : "border-line bg-white text-ink"
            }`}
          >
            {c.name}
          </button>
        ))}
      </div>
    </div>
  );
}
