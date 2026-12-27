"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { HoleMap, LatLng } from "./course";
import { followHole, startTrack, type Track } from "./hole-tracker";
import { playOrder, startsStraight } from "./play";

/** A position good enough to tell which hole the player is on (tee boxes are about 20 m across). */
export const TRACK_GPS_METRES = 30;

/** What the phone remembers for the day: the hole being played, and where the day's golf started. */
type Saved = { day: string; card: string | null; start: number | null; track: Track | null };

const key = (slug: string, memberId: string) => `teeslot:on:${slug}:${memberId}`;

function read(slug: string, memberId: string, today: string): Saved {
  try {
    const v = JSON.parse(localStorage.getItem(key(slug, memberId)) ?? "null") as Saved | null;
    if (v && v.day === today && (v.track == null || Number.isInteger(v.track.hole))) return v;
  } catch {}
  return { day: today, card: null, start: null, track: null };
}

/** The hole this phone last had the player on today (for the Play page's "Carry on"), or null. */
export function rememberedHole(slug: string, memberId: string, today: string): number | null {
  return read(slug, memberId, today).track?.hole ?? null;
}

/**
 * Follows the player from hole to hole on this phone (see lib/hole-tracker), with or without a card, and remembers
 * the hole for the day. `card` is the round being scored, if any: its holes in the order this player plays them
 * and the hole it starts the player on. Without one the holes run in the club's usual order from wherever the day
 * started, round and round.
 */
export function useHoleTrack(o: {
  slug: string;
  memberId: string;
  today: string;
  holes: HoleMap[];
  card: { id: string; order: number[]; start: number } | null;
  startTees: string[];
  fix: (LatLng & { accuracy: number }) | null;
  /** The hole changed without the player choosing it: found again when the screen opened, or they moved on. */
  onAuto: (hole: number, why: "load" | "move") => void;
}) {
  const { slug, memberId, today, holes, startTees } = o;
  const saved = useRef<Saved | null>(null);
  const [tracked, setTracked] = useState<number | null>(null);
  const [start, setStart] = useState<number | null>(null);
  const wrote = useRef(0);
  const ran = useRef(0);
  const onAuto = useRef(o.onAuto);
  onAuto.current = o.onAuto;
  const holesRef = useRef(holes);
  holesRef.current = holes;

  const cardId = o.card?.id ?? null;
  const cardOrder = o.card?.order.join(",") ?? "";
  const cardRef = useRef(o.card);
  cardRef.current = o.card;
  const order = useMemo(() => {
    if (cardId) return cardOrder.split(",").map(Number);
    const from = start ?? 1;
    return playOrder({ holes: 18, nine: 1, start: from, straight: startsStraight(from, startTees, false) });
  }, [cardId, cardOrder, start, startTees]);
  const orderRef = useRef(order);
  orderRef.current = order;
  const loop = !cardId;

  const write = useCallback(
    (now: number) => {
      wrote.current = now;
      try {
        if (saved.current) localStorage.setItem(key(slug, memberId), JSON.stringify(saved.current));
      } catch {}
    },
    [slug, memberId],
  );

  // What the phone remembers, when the screen opens; a card started since then begins on its own first hole unless
  // the player is already on one of its holes.
  useEffect(() => {
    const s = read(slug, memberId, today);
    const card = cardRef.current;
    if (s.card !== cardId) {
      s.card = cardId;
      if (card && (!s.track || !card.order.includes(s.track.hole))) s.track = startTrack(holesRef.current, card.start, null, Date.now());
    }
    saved.current = s;
    setStart(s.start);
    setTracked(s.track?.hole ?? null);
    write(Date.now());
    if (s.track) onAuto.current(s.track.hole, "load");
  }, [slug, memberId, today, cardId, write]);

  // Each good position: is the player still on that hole?
  const fix = o.fix && o.fix.accuracy <= TRACK_GPS_METRES ? o.fix : null;
  useEffect(() => {
    const s = saved.current;
    if (!s || !fix) return;
    const now = Date.now();
    if (now - ran.current < 1500) return;
    ran.current = now;
    const before = s.track?.hole ?? null;
    const next = followHole(holesRef.current, orderRef.current, s.track, fix, now, loop);
    s.track = next;
    // The day's golf starts on the first hole the player is surely on: the order of play runs from there.
    if (!s.card && s.start == null && next?.sure) {
      s.start = next.hole;
      setStart(next.hole);
    }
    const hole = next?.hole ?? null;
    if (hole !== before) {
      setTracked(hole);
      write(now);
      if (hole != null) onAuto.current(hole, "move");
    } else if (now - wrote.current > 10_000) write(now);
  }, [fix, loop, write]);

  /** The player says which hole they are on. */
  const choose = useCallback(
    (hole: number) => {
      const s = saved.current;
      if (!s) return;
      const p = o.fix && o.fix.accuracy <= TRACK_GPS_METRES ? o.fix : null;
      s.track = startTrack(holesRef.current, hole, p, Date.now(), true, s.track?.hole ?? null);
      if (!s.card && s.start == null) {
        s.start = hole;
        setStart(hole);
      }
      setTracked(hole);
      write(Date.now());
    },
    [o.fix, write],
  );

  /** A hole has just been scored: the player moves on to the next (a score never moves them back). */
  const scored = useCallback(
    (hole: number, next: number | null) => {
      const s = saved.current;
      if (!s || next == null || (s.track && s.track.hole !== hole)) return;
      const p = o.fix && o.fix.accuracy <= TRACK_GPS_METRES ? o.fix : null;
      s.track = startTrack(holesRef.current, next, p, Date.now(), true, hole);
      setTracked(next);
      write(Date.now());
    },
    [o.fix, write],
  );

  return { tracked, order, choose, scored, fix };
}
