"use client";

import { useCallback, useEffect, useState } from "react";

/**
 * Pause a round on this phone only (Nasir, 19 Dec 2026): GPS and the round clock stop until Resume.
 * Kept in the phone's storage per card: when it was paused, and minutes paused before, which the pace clock leaves out.
 */
type PauseState = { since: number | null; total: number };
const EVENT = "teeslot:pause";
const key = (groupId: string) => `teeslot:pause:${groupId}`;

function read(groupId: string): PauseState {
  try {
    const v = JSON.parse(localStorage.getItem(key(groupId)) ?? "null");
    return v && typeof v.total === "number" ? v : { since: null, total: 0 };
  } catch {
    return { since: null, total: 0 };
  }
}
function write(groupId: string, s: PauseState) {
  try {
    localStorage.setItem(key(groupId), JSON.stringify(s));
  } catch {}
  window.dispatchEvent(new Event(EVENT));
}

export function pauseRound(groupId: string) {
  const s = read(groupId);
  if (s.since == null) write(groupId, { ...s, since: Date.now() });
}
export function resumeRound(groupId: string) {
  const s = read(groupId);
  if (s.since != null) write(groupId, { since: null, total: s.total + (Date.now() - s.since) });
}
/** Minutes this round has been paused on this phone so far. */
export function pausedMinutes(groupId: string): number {
  const s = read(groupId);
  return Math.floor((s.total + (s.since != null ? Date.now() - s.since : 0)) / 60000);
}

/** Is this card paused on this phone? Follows pause and resume from any screen. */
export function usePause(groupId: string | null | undefined) {
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (!groupId) return setPaused(false);
    const sync = () => setPaused(read(groupId).since != null);
    sync();
    window.addEventListener(EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, [groupId]);
  const pause = useCallback(() => groupId && pauseRound(groupId), [groupId]);
  const resume = useCallback(() => groupId && resumeRound(groupId), [groupId]);
  return { paused, pause, resume };
}
