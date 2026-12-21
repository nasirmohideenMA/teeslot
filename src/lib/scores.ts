import "server-only";
import { db } from "./db";
import { scoreHistory, type RoundIn, type TeeSet } from "./handicap";

export type Round = RoundIn & {
  member_id: string;
  member_name: string;
  marker_id: string | null;
  marker_name: string | null;
  tee_name: string;
  status: "pending" | "confirmed" | "rejected";
  booking_id: string | null;
  putts: number[] | null;
  play_group_id: string | null;
  reminded_at: string | null;
  attested_at: string | null;
  disputed_at: string | null;
  approved_by_name: string | null;
  edited_by_name: string | null;
};

export async function teeSets(clubId: string, all = false): Promise<TeeSet[]> {
  const rows = await db()`
    select id, name, rating::float8 as rating, slope, par, stroke_index, yards, ladies_rating::float8 as ladies_rating, ladies_slope from tee_sets
    where club_id = ${clubId} ${all ? db()`` : db()`and active`} order by rating desc, name`;
  return rows as unknown as TeeSet[];
}

export async function teeMap(clubId: string) {
  return new Map((await teeSets(clubId, true)).map((t) => [t.id, t]));
}

const roundSelect = (where: ReturnType<ReturnType<typeof db>>) => db()`
  select r.id, to_char(r.played_on, 'YYYY-MM-DD') as played_on, r.created_at::text as created_at, r.holes, r.start_hole,
         r.scores, r.tee_set_id, r.member_id, m.name as member_name, m.lady as member_lady, r.marker_id, k.name as marker_name,
         t.name as tee_name, r.status, r.booking_id, r.putts, r.play_group_id, r.reminded_at::text as reminded_at, r.attested_at::text as attested_at, r.disputed_at::text as disputed_at,
         a.name as approved_by_name, e.name as edited_by_name,
         r.source, r.gross_total, r.adjusted_total, r.given_diff::float8 as given_diff, r.given_index::float8 as given_index, r.course_name, r.tee_label
  from rounds r join members m on m.id = r.member_id left join members k on k.id = r.marker_id join tee_sets t on t.id = r.tee_set_id
  left join members a on a.id = r.approved_by left join members e on e.id = r.edited_by
  where ${where}
  order by r.played_on desc, r.created_at desc`;

export async function roundsOf(clubId: string, memberId: string): Promise<Round[]> {
  return (await roundSelect(db()`r.club_id = ${clubId} and r.member_id = ${memberId}`)) as unknown as Round[];
}

/** The member's own rounds from a group card that they haven't accepted yet. */
export async function roundsToAccept(clubId: string, memberId: string): Promise<Round[]> {
  return (await roundSelect(
    db()`r.club_id = ${clubId} and r.member_id = ${memberId} and r.status = 'pending' and r.attested_at is null and r.disputed_at is null`,
  )) as unknown as Round[];
}

export async function roundsToConfirm(clubId: string, markerId: string): Promise<Round[]> {
  return (await roundSelect(
    db()`r.club_id = ${clubId} and r.status = 'pending' and r.attested_at is not null and r.member_id <> ${markerId} and (r.marker_id = ${markerId}
      or exists (select 1 from play_players pp where pp.group_id = r.play_group_id and pp.member_id = ${markerId}))`,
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

/** Every member's current index and number of confirmed rounds (or only these members', which is much lighter). */
export async function clubIndexes(clubId: string, only?: string[]) {
  if (only && !only.length) return new Map<string, { index: number | null; rounds: number; last: string }>();
  const sql = db();
  const [tees, rows] = await Promise.all([
    teeMap(clubId),
    roundSelect(sql`r.club_id = ${clubId} and r.status = 'confirmed' ${only ? sql`and r.member_id in ${sql(only)}` : sql``}`) as unknown as Promise<Round[]>,
  ]);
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

/** Can this member confirm (or turn down) this round? Its marker, or anyone else on the same group card. */
export async function canConfirm(round: Round, memberId: string): Promise<boolean> {
  if (round.status !== "pending" || round.member_id === memberId || !round.attested_at) return false;
  if (round.marker_id === memberId) return true;
  if (!round.play_group_id) return false;
  const [r] = await db()`select 1 from play_players where group_id = ${round.play_group_id} and member_id = ${memberId}`;
  return !!r;
}

/** Rounds waiting for the secretary: no partner to confirm, or not confirmed in the club's time. */
export async function roundsForApproval(clubId: string): Promise<Round[]> {
  return (await roundSelect(
    db()`r.club_id = ${clubId} and r.status = 'pending' and (r.marker_id is null or r.reminded_at is not null or r.disputed_at is not null)`,
  )) as unknown as Round[];
}

export type PlayingIndex = { index: number; from: "ghin" | "club"; lady: boolean };

/**
 * The index each member plays off for net scores, points and competitions: their official GHIN index
 * when the club uses it and the secretary has entered one, otherwise their club handicap.
 */
export async function playingIndexes(clubId: string, source: "ghin" | "club", only?: string[]): Promise<Map<string, PlayingIndex>> {
  const out = new Map<string, PlayingIndex>();
  if (only && !only.length) return out;
  const sql = db();
  const just = only ? sql`and id in ${sql(only)}` : sql``;
  const ladies = new Set((await sql`select id from members where club_id = ${clubId} and lady ${just}`).map((r) => r.id as string));
  for (const [id, h] of await clubIndexes(clubId, only)) if (h.index != null) out.set(id, { index: h.index, from: "club", lady: ladies.has(id) });
  // Guests from other clubs play off the club handicap they gave us.
  const guests = await sql`select id, own_handicap::float8 as v from members where club_id = ${clubId} and play_guest and own_handicap is not null ${just}`;
  for (const g of guests) out.set(g.id as string, { index: g.v as number, from: "club", lady: ladies.has(g.id as string) });
  if (source === "ghin") {
    const rows = await sql`select id, official_index::float8 as v from members where club_id = ${clubId} and official_index is not null ${just}`;
    for (const r of rows) out.set(r.id as string, { index: r.v as number, from: "ghin", lady: ladies.has(r.id as string) });
  }
  return out;
}

/** One member's official GHIN index, if the club plays off it and one is entered. */
export async function officialIndex(clubId: string, memberId: string, source: "ghin" | "club"): Promise<number | null> {
  if (source !== "ghin") return null;
  const [r] = await db()`select official_index::float8 as v from members where id = ${memberId} and club_id = ${clubId}`;
  return (r?.v as number | null) ?? null;
}
