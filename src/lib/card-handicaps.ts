import { handicapOf } from "./scores";
import { courseHandicap, type TeeSet } from "./handicap";

/** Course handicap on these tees for each member in a group (by member id); members with no index yet are left out. */
export async function courseHandicaps(clubId: string, memberIds: string[], tee: TeeSet | undefined, tees: Map<string, TeeSet>) {
  if (!tee) return {};
  const ids = [...new Set(memberIds)];
  const out: Record<string, number> = {};
  const indexes = await Promise.all(ids.map((id) => handicapOf(clubId, id, tees).then((h) => h.index)));
  ids.forEach((id, i) => {
    const index = indexes[i];
    if (index != null) out[id] = courseHandicap(index, tee);
  });
  return out;
}
