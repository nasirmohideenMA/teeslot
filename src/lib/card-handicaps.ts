import { playingIndexes } from "./scores";
import { courseHandicap, forPlayer, type TeeSet } from "./handicap";

/**
 * Course handicap on these tees for each member in a group (by member id), off the index the club plays off
 * (official GHIN index where entered, or the club handicap). Members with no index are left out.
 * `from` says which handicap each one is.
 */
export async function courseHandicaps(clubId: string, memberIds: string[], tee: TeeSet | undefined, source: "ghin" | "club") {
  const hcps: Record<string, number> = {};
  const from: Record<string, "ghin" | "club"> = {};
  if (!tee) return { hcps, from };
  const ids = [...new Set(memberIds)];
  const all = await playingIndexes(clubId, source, ids);
  for (const id of ids) {
    const p = all.get(id);
    if (!p) continue;
    hcps[id] = courseHandicap(p.index, forPlayer(tee, p.lady));
    from[id] = p.from;
  }
  return { hcps, from };
}

/** A short line for the card saying which handicap the net scores use. */
export function handicapNote(names: { id: string; name: string }[], from: Record<string, "ghin" | "club">): string | null {
  const with_ = names.filter((n) => from[n.id]);
  if (!with_.length) return null;
  const ghin = with_.filter((n) => from[n.id] === "ghin").map((n) => n.name);
  const club = with_.filter((n) => from[n.id] === "club").map((n) => n.name);
  if (!ghin.length) return "Net and points off the club handicap.";
  if (!club.length) return "Net and points off the GHIN index.";
  return `Net and points off the GHIN index for ${ghin.join(", ")}; club handicap for ${club.join(", ")}.`;
}
