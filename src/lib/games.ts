// Find a game: suggested partners and free tee times in a window. Pure functions only.

export type PartnerInfo = {
  id: string;
  name: string;
  index: number | null; // club handicap index
  usualMinutes: number | null; // usual tee time, minutes after midnight
  rounds: number; // past bookings looked at
};

/** The middle of a member's past tee times, in minutes after midnight. */
export function usualTeeTime(minutes: number[]): number | null {
  if (!minutes.length) return null;
  const s = [...minutes].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
}

export type Suggestion = PartnerInfo & { score: number; why: string[] };

/**
 * Members who play at about the same level and the same time of day.
 * Lower score is a better match: 1 point per stroke of handicap difference and 2 per hour of tee time difference.
 * A member with nothing in common (no index and no bookings) is left out.
 */
export function suggestPartners(me: Pick<PartnerInfo, "id" | "index" | "usualMinutes">, others: PartnerInfo[], limit = 5): Suggestion[] {
  const out: Suggestion[] = [];
  for (const o of others) {
    if (o.id === me.id) continue;
    const why: string[] = [];
    let score = 0;
    let known = 0;
    if (me.index != null && o.index != null) {
      const d = Math.abs(me.index - o.index);
      if (d > 8) continue; // too far apart to make a good game
      score += d;
      known++;
      if (d <= 3) why.push("similar handicap");
    } else score += 6;
    if (me.usualMinutes != null && o.usualMinutes != null) {
      const h = Math.abs(me.usualMinutes - o.usualMinutes) / 60;
      score += h * 2;
      known++;
      if (h <= 1) why.push("plays at the same time");
    } else score += 4;
    if (!known) continue;
    out.push({ ...o, score: Math.round(score * 10) / 10, why });
  }
  return out.sort((a, b) => a.score - b.score || a.name.localeCompare(b.name)).slice(0, limit);
}

/** Tee times in [from, to] that are not taken. Times are "HH:MM". */
export function freeTimesInWindow(times: string[], from: string, to: string, taken: (t: string) => boolean): string[] {
  return times.filter((t) => t >= from.slice(0, 5) && t <= to.slice(0, 5) && !taken(t));
}

export type GameCheck = { players: number; maxPlayers: number; alreadyIn: boolean; date: string; today: string; status: string };

export function checkJoin(c: GameCheck): string | null {
  if (c.status !== "open") return "This game is no longer open.";
  if (c.date < c.today) return "This game has already happened.";
  if (c.alreadyIn) return "You are already in this game.";
  if (c.players >= c.maxPlayers) return "This game is full.";
  return null;
}
