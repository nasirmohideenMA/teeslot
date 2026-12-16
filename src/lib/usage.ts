// Plain helpers for the owner's usage report (unit tested).
import type { Area } from "./usage-track";

export const AREA_LABEL: Record<Area, string> = {
  home: "Home",
  booking: "Tee booking",
  play: "Play and scores",
  competitions: "Competitions",
  bill: "Bill",
  club: "Club",
  me: "Me",
  manage: "Manage",
  desk: "Desk",
  other: "Other",
};

/** Data in a short, friendly form: 820 KB, 4.2 MB, 1.3 GB. */
export function formatBytes(n: number): string {
  if (n < 1024 * 1024) return `${Math.max(0, Math.round(n / 1024))} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(n < 10 * 1024 ** 2 ? 1 : 0)} MB`;
  return `${(n / 1024 ** 3).toFixed(1)} GB`;
}

/** When someone was last seen: "Just now", "12 min ago", "3 h ago", "Yesterday", "4 days ago", "12 Nov". */
export function ago(at: Date, now: Date = new Date()): string {
  const min = Math.floor((now.getTime() - at.getTime()) / 60_000);
  if (min < 2) return "Just now";
  if (min < 60) return `${min} min ago`;
  if (min < 24 * 60) return `${Math.floor(min / 60)} h ago`;
  const days = Math.floor(min / (24 * 60));
  if (days === 1) return "Yesterday";
  if (days < 30) return `${days} days ago`;
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" }).format(at);
}

/** Time of day in India, e.g. "6:42 AM". */
export const clockIndia = (at: Date) =>
  new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" }).format(at).toUpperCase();
