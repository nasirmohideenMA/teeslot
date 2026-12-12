import "server-only";
import { db } from "./db";
import { clubIndexes } from "./scores";
import { suggestPartners, usualTeeTime, type PartnerInfo } from "./games";
import { toMinutes } from "./rules";

export type GamePost = {
  id: string;
  member_id: string;
  member_name: string;
  play_date: string;
  from_time: string;
  to_time: string;
  holes: number;
  note: string | null;
  status: "open" | "closed";
  players: { id: string; name: string; phone: string }[];
};

const postSelect = (where: ReturnType<ReturnType<typeof db>>) => db()`
  select g.id, g.member_id, m.name as member_name, to_char(g.play_date, 'YYYY-MM-DD') as play_date,
         to_char(g.from_time, 'HH24:MI') as from_time, to_char(g.to_time, 'HH24:MI') as to_time, g.holes, g.note, g.status,
         coalesce((select json_agg(json_build_object('id', x.id, 'name', x.name, 'phone', x.phone) order by p.joined_at)
                   from game_post_players p join members x on x.id = p.member_id where p.post_id = g.id), '[]') as players
  from game_posts g join members m on m.id = g.member_id
  where ${where}
  order by g.play_date, g.from_time`;

export async function openGames(clubId: string, today: string): Promise<GamePost[]> {
  return (await postSelect(db()`g.club_id = ${clubId} and g.status = 'open' and g.play_date >= ${today}`)) as unknown as GamePost[];
}

export async function getGame(clubId: string, id: string): Promise<GamePost | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const [g] = await postSelect(db()`g.club_id = ${clubId} and g.id = ${id}`);
  return (g as unknown as GamePost) ?? null;
}

/** For each game: a live booking that day, inside the time window, with at least two of its players. */
export async function bookedGames(clubId: string, posts: GamePost[]) {
  const out = new Map<string, { id: string; tee_time: string }>();
  for (const p of posts) {
    if (p.players.length < 2) continue;
    const [b] = await db()`
      select b.id, to_char(b.tee_time, 'HH24:MI') as tee_time from bookings b
      where b.club_id = ${clubId} and b.play_date = ${p.play_date} and b.status <> 'cancelled'
        and b.tee_time between ${p.from_time} and ${p.to_time}
        and (select count(*) from booking_players x where x.booking_id = b.id and x.member_id in ${db()(p.players.map((q) => q.id))}) >= 2
      order by b.tee_time limit 1`;
    if (b) out.set(p.id, b as { id: string; tee_time: string });
  }
  return out;
}

/** Members with a similar club handicap and usual tee time to this member. */
export async function partnerSuggestions(clubId: string, memberId: string, today: string) {
  const [indexes, members, times] = await Promise.all([
    clubIndexes(clubId),
    db()`select id, name, phone from members where club_id = ${clubId} and active and (role = 'member' or lower(category) <> 'staff')`,
    db()`
      select p.member_id, to_char(b.tee_time, 'HH24:MI') as t from bookings b join booking_players p on p.booking_id = b.id
      where b.club_id = ${clubId} and b.status <> 'cancelled' and p.member_id is not null
        and b.play_date between ${today}::date - 365 and ${today}`,
  ]);
  const byMember = new Map<string, number[]>();
  for (const r of times) byMember.set(r.member_id, [...(byMember.get(r.member_id) ?? []), toMinutes(r.t)]);
  const info = (id: string, name: string): PartnerInfo => ({
    id,
    name,
    index: indexes.get(id)?.index ?? null,
    usualMinutes: usualTeeTime(byMember.get(id) ?? []),
    rounds: byMember.get(id)?.length ?? 0,
  });
  const me = info(memberId, "");
  const phones = new Map(members.map((m) => [m.id as string, m.phone as string]));
  return {
    me,
    list: suggestPartners(me, members.map((m) => info(m.id, m.name))).map((s) => ({ ...s, phone: phones.get(s.id) ?? "" })),
  };
}
