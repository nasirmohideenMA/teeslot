import "server-only";
import { db } from "./db";
import { playOrder, resolveHole, type Entry, type HoleScore } from "./play";

export type LivePlayer = {
  id: string;
  memberId: string | null;
  name: string;
  /** Not a member's handicap round: a guest by name, or a guest from another club signed in to play. */
  guest: boolean;
  holes: Record<number, HoleScore>;
  roundId: string | null;
  roundStatus: "pending" | "confirmed" | "rejected" | null;
  markerId: string | null;
  accepted: boolean; // the player accepted their own score
  fromHole: number | null; // joined part way round, on this hole
  toHole: number | null; // left the round after this hole (their holes stay on the card)
};

/** The group's shared card, as every phone in the group sees it. */
export type LiveCard = {
  id: string;
  playedOn: string;
  teeId: string;
  holes: 9 | 18;
  nine: 1 | 10;
  start: number;
  straight: boolean; // holes run on by number from the start
  competition: boolean; // a competition round: no "finish after 9?" question
  order: number[]; // holes in the order played (only the first nine when finished after nine)
  endedAfter: number | null; // an 18-hole card finished after 9
  turnAnswered: boolean; // someone answered "play on or finish after 9?"
  status: "playing" | "finished" | "abandoned";
  createdBy: string;
  bookingId: string | null;
  players: LivePlayer[];
  version: string; // changes whenever anyone enters a score
};

/** The round a member is playing now (started today or yesterday and not finished), if any. */
export async function activeGroupId(clubId: string, memberId: string, today: string): Promise<string | null> {
  const [g] = await db()`
    select g.id from play_groups g join play_players p on p.group_id = g.id
    where g.club_id = ${clubId} and p.member_id = ${memberId} and p.to_hole is null and g.status = 'playing'
      and g.played_on >= ${today}::date - 1
    order by g.created_at desc limit 1`;
  return (g?.id as string) ?? null;
}

export async function liveCard(clubId: string, groupId: string): Promise<LiveCard | null> {
  if (!/^[0-9a-f-]{36}$/i.test(groupId)) return null;
  const sql = db();
  const [g] = await sql`
    select id, to_char(played_on, 'YYYY-MM-DD') as played_on, tee_set_id, holes, nine, start_hole, status, created_by, booking_id,
           ended_after, turn_answered, straight, competition
    from play_groups where id = ${groupId} and club_id = ${clubId}`;
  if (!g) return null;
  const players = await sql`
    select p.id, p.member_id, coalesce(m.name, p.guest_name) as name, (p.member_id is null or coalesce(m.play_guest, false)) as guest, p.round_id,
           r.status as round_status, r.marker_id, r.attested_at is not null as accepted, p.from_hole, p.to_hole
    from play_players p left join members m on m.id = p.member_id left join rounds r on r.id = p.round_id
    where p.group_id = ${groupId} order by p.position, p.id`;
  const scores = await sql`
    select s.player_id, s.hole, s.entered_by, s.strokes, s.putts, s.assumed, s.updated_at::text as at
    from play_scores s join play_players p on p.id = s.player_id where p.group_id = ${groupId}`;
  const setup = { holes: g.holes as 9 | 18, nine: g.nine as 1 | 10, start: g.start_hole as number, straight: !!g.straight };
  const byKey = new Map<string, Entry[]>();
  let version = "";
  for (const s of scores) {
    const k = `${s.player_id}:${s.hole}`;
    byKey.set(k, [...(byKey.get(k) ?? []), { by: s.entered_by, strokes: s.strokes, putts: s.putts, at: s.at, assumed: s.assumed }]);
    if (s.at > version) version = s.at;
  }
  return {
    id: g.id,
    playedOn: g.played_on,
    teeId: g.tee_set_id,
    ...setup,
    order: playOrder(setup).slice(0, g.ended_after ?? setup.holes),
    competition: !!g.competition,
    endedAfter: g.ended_after ?? null,
    turnAnswered: !!g.turn_answered,
    status: g.status,
    createdBy: g.created_by,
    bookingId: g.booking_id,
    version: `${version}|${scores.length}|${g.status}|${players.length}|${g.ended_after ?? ""}|${g.turn_answered}`,
    players: players.map((p) => ({
      id: p.id,
      memberId: p.member_id,
      name: p.name,
      guest: p.guest,
      roundId: p.round_id,
      roundStatus: p.round_status ?? null,
      markerId: p.marker_id ?? null,
      accepted: !!p.accepted,
      fromHole: p.from_hole ?? null,
      toHole: p.to_hole ?? null,
      holes: Object.fromEntries(
        Array.from({ length: 18 }, (_, i) => i + 1).map((h) => [h, resolveHole(byKey.get(`${p.id}:${h}`) ?? [])]),
      ),
    })),
  };
}

/** Is this member one of the players on the card? */
export async function inGroup(groupId: string, memberId: string) {
  const [r] = await db()`select 1 from play_players where group_id = ${groupId} and member_id = ${memberId}`;
  return !!r;
}
