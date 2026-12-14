import "server-only";
import { db } from "./db";
import { scoreHistory, type RoundIn, type TeeSet } from "./handicap";

export type Round = RoundIn & {
  member_id: string;
  member_name: string;
  marker_id: string;
  marker_name: string;
  tee_name: string;
  status: "pending" | "confirmed" | "rejected";
  booking_id: string | null;
  putts: number[] | null;
};

export async function teeSets(clubId: string, all = false): Promise<TeeSet[]> {
  const rows = await db()`
    select id, name, rating::float8 as rating, slope, par, stroke_index from tee_sets
    where club_id = ${clubId} ${all ? db()`` : db()`and active`} order by rating desc, name`;
  return rows as unknown as TeeSet[];
}

export async function teeMap(clubId: string) {
  return new Map((await teeSets(clubId, true)).map((t) => [t.id, t]));
}

const roundSelect = (where: ReturnType<ReturnType<typeof db>>) => db()`
  select r.id, to_char(r.played_on, 'YYYY-MM-DD') as played_on, r.created_at::text as created_at, r.holes, r.start_hole,
         r.scores, r.tee_set_id, r.member_id, m.name as member_name, r.marker_id, k.name as marker_name,
         t.name as tee_name, r.status, r.booking_id, r.putts
  from rounds r join members m on m.id = r.member_id join members k on k.id = r.marker_id join tee_sets t on t.id = r.tee_set_id
  where ${where}
  order by r.played_on desc, r.created_at desc`;

export async function roundsOf(clubId: string, memberId: string): Promise<Round[]> {
  return (await roundSelect(db()`r.club_id = ${clubId} and r.member_id = ${memberId}`)) as unknown as Round[];
}

export async function roundsToConfirm(clubId: string, markerId: string): Promise<Round[]> {
  return (await roundSelect(
    db()`r.club_id = ${clubId} and r.marker_id = ${markerId} and r.status = 'pending'`,
  )) as unknown as Round[];
}

export async function getRound(clubId: string, id: string): Promise<Round | null> {
  const [r] = await roundSelect(db()`r.club_id = ${clubId} and r.id = ${id}`);
  return (r as unknown as Round) ?? null;
}

/** A member's confirmed rounds worked through the handicap rules. */
export async function handicapOf(clubId: string, memberId: string, tees?: Map<string, TeeSet>) {
  const t = tees ?? (await teeMap(clubId));
  const rounds = (await roundsOf(clubId, memberId)).filter((r) => r.status === "confirmed");
  return scoreHistory(rounds, t);
}

/** Every member's current index and number of confirmed rounds. */
export async function clubIndexes(clubId: string) {
  const tees = await teeMap(clubId);
  const rows = (await roundSelect(db()`r.club_id = ${clubId} and r.status = 'confirmed'`)) as unknown as Round[];
  const by = new Map<string, Round[]>();
  for (const r of rows) by.set(r.member_id, [...(by.get(r.member_id) ?? []), r]);
  return new Map(
    [...by].map(([id, rs]) => {
      const h = scoreHistory(rs, tees);
      return [id, { index: h.index, rounds: rs.length, last: rs[0].played_on }];
    }),
  );
}

export type BookingToScore = { id: string; play_date: string; tee_time: string; partners: { id: string; name: string }[] };

/** Recent bookings the member played in and hasn't entered a score for yet. */
export async function bookingsToScore(clubId: string, memberId: string, today: string): Promise<BookingToScore[]> {
  return (await db()`
    select b.id, to_char(b.play_date, 'YYYY-MM-DD') as play_date, to_char(b.tee_time, 'HH24:MI') as tee_time,
      coalesce(json_agg(json_build_object('id', m.id, 'name', m.name) order by m.name)
        filter (where m.id is not null and m.id <> ${memberId}), '[]') as partners
    from bookings b
    join booking_players me on me.booking_id = b.id and me.member_id = ${memberId}
    left join booking_players p on p.booking_id = b.id
    left join members m on m.id = p.member_id
    where b.club_id = ${clubId} and b.status <> 'cancelled'
      and b.play_date between ${today}::date - 14 and ${today}
      and not exists (select 1 from rounds r where r.booking_id = b.id and r.member_id = ${memberId})
    group by b.id
    order by b.play_date desc, b.tee_time desc`) as unknown as BookingToScore[];
}
