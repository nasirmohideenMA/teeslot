"use client";

import { useEffect, useState } from "react";
import { formatDuration, paceOf } from "@/lib/course";
import { pausedMinutes } from "@/lib/pause";

export type RoundPace = {
  minutesIn: number; // minutes since the round started, when the page was made
  target: number; // the club's time for this round
  holes: 9 | 18;
  startHole: number;
  holesDone: number; // holes on the card
  groupId?: string; // time paused on this phone is left out
};

/** A small round clock against the club's pace. Tap for the target. Shows nothing it can't work out. */
export default function PaceChip({ pace }: { pace: RoundPace }) {
  const [since, setSince] = useState(0);
  const [open, setOpen] = useState(false);
  const [paused, setPaused] = useState(0);
  useEffect(() => {
    const at = Date.now();
    const tick = () => {
      setSince(Math.floor((Date.now() - at) / 60000));
      if (pace.groupId) setPaused(pausedMinutes(pace.groupId));
    };
    tick();
    const t = setInterval(tick, 30000);
    return () => clearInterval(t);
  }, [pace.groupId]);
  const p = paceOf({
    teeMinutes: 0,
    nowMinutes: pace.minutesIn + since - paused,
    startHole: pace.startHole,
    currentHole: null,
    holesDone: pace.holesDone,
    holes: pace.holes,
    paceMinutes: pace.target,
  });
  // A round left open long after it ended (hours behind) says nothing useful about pace: no chip.
  if (!p.started || p.minutesOnCourse > pace.target + 120 || (p.lateBy ?? 0) > 120) return null;
  const late = p.lateBy;
  const tone = late == null ? "bg-neutral-400" : p.slow ? "bg-red-500" : late > 0 ? "bg-amber-400" : "bg-green-500";
  const word = late == null ? null : late > 0 ? `${late} min behind` : "On time";
  return (
    <button
      type="button"
      onClick={() => setOpen(!open)}
      aria-expanded={open}
      className="pointer-events-auto inline-flex min-h-10 items-center gap-2 rounded-full bg-white/95 px-3.5 text-[15px] font-semibold shadow-sm"
      data-testid="pace-chip"
    >
      <span className={`size-3 rounded-full ${tone}`} aria-hidden />
      <span className="num">{formatDuration(p.minutesOnCourse)}</span>
      {word && <span className={p.slow ? "text-red-700" : late != null && late > 0 ? "text-amber-700" : "text-green-700"}>· {word}</span>}
      {open && (
        <span className="font-medium text-muted">
          · Club pace {formatDuration(pace.target)} for {pace.holes}
        </span>
      )}
    </button>
  );
}
