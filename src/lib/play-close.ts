import "server-only";
import { db } from "./db";
import { closedRound, confirmerFor } from "./play";
import { liveCard } from "./play-data";

/**
 * Close a card that won't be finished the usual way (everyone left, or left open overnight): each member's
 * agreed holes are kept, and a full front or back nine (or all 18) goes to their scores for a partner to attest.
 * A card with no member holes at all is dropped. Safe to run again.
 */
export async function closeGroup(clubId: string, groupId: string): Promise<"finished" | "abandoned" | null> {
  const card = await liveCard(clubId, groupId);
  if (!card || card.status !== "playing") return null;
  const members = card.players.filter((p) => p.memberId && !p.guest).map((p) => p.memberId!);
  const sql = db();
  return sql.begin(async (tx) => {
    const kept = card.players.filter((p) => p.memberId && closedRound(card.order, p).played.length > 0);
    const status = kept.length ? "finished" : "abandoned";
    const [g] = await tx`update play_groups set status = ${status}, finished_at = now() where id = ${groupId} and status = 'playing' returning id`;
    if (!g) return null;
    for (const p of kept) {
      const { kind } = closedRound(card.order, p);
      if (!kind || p.guest) continue; // guests' rounds are casual: kept on the card only
      const holes = Array.from({ length: kind.holes }, (_, i) => kind.start + i);
      const ok = holes.map((h) => p.holes[h]) as { strokes: number; putts: number | null }[];
      const putts = ok.every((s) => s.putts != null) ? ok.map((s) => s.putts!) : null;
      const [round] = await tx`
        insert into rounds (club_id, member_id, tee_set_id, played_on, start_hole, holes, scores, putts, marker_id, booking_id, play_group_id)
        values (${clubId}, ${p.memberId}, ${card.teeId}, ${card.playedOn}, ${kind.start}, ${kind.holes}, ${ok.map((s) => s.strokes)}, ${putts},
          ${confirmerFor(p.memberId!, members, null)}, ${card.bookingId}, ${groupId})
        on conflict do nothing returning id`;
      if (round) await tx`update play_players set round_id = ${round.id} where id = ${p.id}`;
    }
    return status;
  });
}

/** Overnight: a round left open (paused or unfinished) on an earlier day closes, keeping the holes played. */
export async function closeOvernight(clubId: string): Promise<number> {
  const sql = db();
  const stale = await sql`
    select g.id from play_groups g join clubs c on c.id = g.club_id
    where g.club_id = ${clubId} and g.status = 'playing'
      and g.played_on < (now() at time zone c.timezone)::date`;
  let n = 0;
  for (const g of stale) if (await closeGroup(clubId, g.id as string)) n++;
  return n;
}
