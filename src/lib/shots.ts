// Measure shot (where the player hit, then at the ball): pure helpers (no database), shared by the phone and the server.
import { CLUBS, clubName, haversine, type HoleMap, type LatLng } from "./course";

/** A tee counts as "where you hit from" when the phone was this close to it. */
export const AT_TEE_METRES = 25;
/** Positions less accurate than this don't give a shot distance. */
export const GOOD_FIX_METRES = 30;
/** Shots shorter or longer than this are mistakes (a double tap, a lost signal). */
export const MIN_SHOT_METRES = 5;
export const MAX_SHOT_METRES = 320;
/** A club needs this many marked shots before its own distance is offered. */
export const MIN_SHOTS = 3;

export type Fix = LatLng & { accuracy: number };

/** Is the player standing on one of this hole's tees? */
export function atTee(hole: HoleMap, fix: Fix | null): boolean {
  if (!fix || fix.accuracy > GOOD_FIX_METRES) return false;
  return hole.tees.some((t) => haversine(t, fix) <= AT_TEE_METRES);
}

/** Length of a marked shot in metres, or null when it can't be trusted. */
export function shotMetres(from: LatLng | null, to: Fix | null): number | null {
  if (!from || !to || to.accuracy > GOOD_FIX_METRES) return null;
  const m = haversine(from, to);
  return m >= MIN_SHOT_METRES && m <= MAX_SHOT_METRES ? Math.round(m * 10) / 10 : null;
}

export const isClubName = (s: unknown): s is string => clubName(s) != null;

/** Middle value: one topped or flushed shot doesn't move it much. */
export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const i = Math.floor(s.length / 2);
  return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2;
}

/** A measured shot this far off the player's usual distance with that club is odd (a top, a flier) and left out. */
export const ODD_SHOT = 0.2;

/** A club's measured distance: `shots` counted, `dropped` left out as odd. */
export type ShotStat = { club: string; yards: number; shots: number; dropped: number };

/**
 * The player's real distance with each club (average, in yards), from shots where they said the club. Shots more than
 * 20% shorter or longer than the club's middle shot are left out, so one topped or flushed shot doesn't move it.
 */
export function clubStats(shots: { club: string | null; metres: number | null }[]): ShotStat[] {
  const by = new Map<string, number[]>();
  for (const s of shots)
    if (s.club && isClubName(s.club) && s.metres != null) {
      const n = clubName(s.club)!;
      by.set(n, [...(by.get(n) ?? []), s.metres]);
    }
  return CLUBS.filter(([n]) => by.has(n)).map(([n]) => {
    const all = by.get(n)!;
    const mid = median(all)!;
    const close = all.filter((m) => Math.abs(m - mid) <= mid * ODD_SHOT);
    const kept = all.length >= MIN_SHOTS && close.length ? close : all;
    const avg = kept.reduce((a, b) => a + b, 0) / kept.length;
    return { club: n, yards: Math.round(avg / 0.9144), shots: kept.length, dropped: all.length - kept.length };
  });
}
