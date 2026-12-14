"use client";

import { useEffect, useState } from "react";
import type { PlayCard } from "@/lib/play";

// The round being played is kept on the phone (same key as before, so a card in progress survives the update).
export const cardKey = (slug: string, memberId: string) => `teeslot:card:${slug}:${memberId}`;

export function readCard(key: string): PlayCard | null {
  try {
    const c = JSON.parse(localStorage.getItem(key) ?? "null");
    return c && typeof c.date === "string" && c.scores && typeof c.scores === "object" ? (c as PlayCard) : null;
  } catch {
    return null;
  }
}

export function writeCard(key: string, card: PlayCard | null) {
  try {
    if (card) localStorage.setItem(key, JSON.stringify(card));
    else localStorage.removeItem(key);
  } catch {}
}

/** The card on this phone, read after the page has loaded (null until then, and when there is none). */
export function useStoredCard(slug: string, memberId: string) {
  const key = cardKey(slug, memberId);
  const [card, setCard] = useState<PlayCard | null>(null);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    setCard(readCard(key));
    setLoaded(true);
  }, [key]);
  return { key, card, loaded, setCard };
}
