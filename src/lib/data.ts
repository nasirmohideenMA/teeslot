import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { db } from "./db";
import { normalizeRules, type Block, type Rules } from "./rules";
import { normalizeBilling, type BillingSettings } from "./billing";
import { readSession } from "./session";
import { clubNow } from "./time";
import { can, playOnly, type Permission } from "./permissions";

export type Club = {
  id: string;
  slug: string;
  name: string;
  brand_color: string;
  desk_phone: string | null;
  timezone: string;
  rules: Rules;
  billing: BillingSettings;
  tv_key: string;
  checkin_key: string;
  consent_required: boolean; // ask each person for privacy consent once, at first sign-in
  logo: string | null; // folder in /public with logo and app icons, e.g. "/clubs/pilikula"
  card_marks?: "standard" | "club"; // score card marks: usual, or the club's own (circle = par, triangle = birdie)
  flag?: "front" | "middle" | "back" | null; // the day's flag position, set by the desk
  flag_on?: string | null; // the day (YYYY-MM-DD) that flag is for
  sheltered_holes?: number[]; // holes sheltered by trees: less wind felt there (secretary marks them)
  play_only?: boolean; // ordinary members see only Play; the committee and staff see the whole app
};

export type Member = {
  id: string;
  club_id: string;
  name: string;
  phone: string;
  category: string;
  /** Plays off the ladies' course rating and slope. */
  lady?: boolean;
  role: "member" | "staff" | "admin";
  active: boolean;
  family_of: string | null;
  joined_on: string;
  email: string | null;
  permissions: string[];
  photo: string | null;
  show_phone: boolean;
  consent_at: string | null;
  is_owner?: boolean; // the product owner: sees the usage report
  club_role: string | null; // title shown with the name: Captain, Treasurer, Coach…
  /** A guest from another club: signs in with name and mobile, sees only Play, rounds are casual. */
  play_guest?: boolean;
  /** A guest's own club handicap, typed by them. */
  own_handicap?: number | null;
  /** An ordinary member the secretary has given the whole app, at a club whose members see only Play. */
  full_app?: boolean;
};

export type Player = {
  id: string;
  member_id: string | null;
  name: string;
  is_guest: boolean;
  guest_fee: number | null;
  fee_settled: boolean;
  guest_phone: string | null;
  category: string | null;
  family_of: string | null;
  arrived: boolean;
  no_show: boolean;
};

export type Booking = {
  id: string;
  play_date: string;
  tee_time: string; // HH:MM
  start_tee: string;
  status: "booked" | "checked_in" | "cancelled";
  booked_by: string;
  booked_by_name: string;
  notes: string | null;
  holes: 9 | 18;
  buggies: number;
  caddies: number;
  cancel_reason: string | null;
  players: Player[];
};

export const getClub = cache(async (slug: string): Promise<Club | null> => {
  const [row] = await db()`select * from clubs where slug = ${slug}`;
  if (!row) return null;
  return { ...(row as unknown as Club), rules: normalizeRules(row.rules), billing: normalizeBilling(row.billing) };
});

export async function getClubOr404(slug: string) {
  const club = await getClub(slug);
  if (!club) notFound();
  return club;
}

export const currentMember = cache(async (slug: string) => {
  const club = await getClubOr404(slug);
  const s = await readSession();
  if (!s || s.clubId !== club.id || s.visitorId) return { club, member: null }; // visitors are never members
  // Guests are never active (so they stay out of every member list) but may sign in to play.
  const [m] = await db()`select *, to_char(joined_on, 'YYYY-MM-DD') as joined_on, own_handicap::float8 as own_handicap from members
    where id = ${s.memberId} and club_id = ${club.id} and (active or play_guest)`;
  return { club, member: (m as unknown as Member) ?? null };
});

/**
 * Signed-in member of this club, or send them to sign in. Some people only ever reach Play (see playOnly): guests
 * from other clubs, and ordinary members of a club that shows its members only Play. Pages and actions they may
 * use pass { guests: true } (guests and members) or { play: true } (members, not guests); everything else sends
 * them to Play.
 */
export async function requireMember(slug: string, roles?: Member["role"][], opts?: { guests?: boolean; play?: boolean }) {
  const { club, member } = await currentMember(slug);
  if (!member) redirect(`/${slug}/login`);
  if (member.play_guest ? !opts?.guests : !opts?.guests && !opts?.play && playOnly(club, member)) redirect(`/${slug}/play`);
  if (roles && !roles.includes(member.role)) redirect(`/${slug}`);
  return { club, member, now: clubNow(club.timezone) };
}

/** Must this person accept the privacy notice before using the app? Only once the club has turned consent on. */
export const needsConsent = (club: Pick<Club, "consent_required">, m: Pick<Member, "consent_at"> | null) =>
  !!m && club.consent_required && !m.consent_at;

/** Desk staff who run the tee sheet (can book for others and override rules). */
export const isStaff = (m: Member) => can(m, "teesheet");

/** Signed-in staff member with this permission (admins always have it). */
export async function requirePermission(slug: string, p: Permission) {
  const r = await requireMember(slug);
  if (!can(r.member, p)) redirect(`/${slug}`);
  return r;
}

const bookingSelect = (where: ReturnType<ReturnType<typeof db>>) => db()`
  select b.id, to_char(b.play_date, 'YYYY-MM-DD') as play_date, to_char(b.tee_time, 'HH24:MI') as tee_time,
         b.start_tee, b.status, b.booked_by, bm.name as booked_by_name, b.notes,
         b.holes, b.buggies, b.caddies, b.cancel_reason,
         coalesce(json_agg(json_build_object(
           'id', p.id, 'member_id', p.member_id, 'name', coalesce(pm.name, p.guest_name),
           'is_guest', p.member_id is null, 'guest_fee', p.guest_fee, 'fee_settled', p.fee_settled,
           'guest_phone', p.guest_phone, 'category', pm.category, 'family_of', pm.family_of,
           'arrived', p.arrived_at is not null, 'no_show', p.no_show_at is not null
         ) order by p.member_id is distinct from b.booked_by, p.member_id is null, coalesce(pm.name, p.guest_name)) filter (where p.id is not null), '[]') as players
  from bookings b
  join members bm on bm.id = b.booked_by
  left join booking_players p on p.booking_id = b.id
  left join members pm on pm.id = p.member_id
  where ${where}
  group by b.id, bm.name
  order by b.play_date, b.tee_time, b.start_tee`;

export async function dayBookings(clubId: string, date: string): Promise<Booking[]> {
  return (await bookingSelect(
    db()`b.club_id = ${clubId} and b.play_date = ${date} and b.status <> 'cancelled'`,
  )) as unknown as Booking[];
}

export async function getBooking(clubId: string, id: string): Promise<Booking | null> {
  // A mistyped or old link is "not found", not an error page.
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null;
  const [b] = await bookingSelect(db()`b.club_id = ${clubId} and b.id = ${id}`);
  return (b as unknown as Booking) ?? null;
}

/** Live future bookings the member plays in or made. */
export async function myBookings(clubId: string, memberId: string, today: string): Promise<Booking[]> {
  return (await bookingSelect(db()`
    b.club_id = ${clubId} and b.status <> 'cancelled' and b.play_date >= ${today}
    and (b.booked_by = ${memberId} or exists (
      select 1 from booking_players x where x.booking_id = b.id and x.member_id = ${memberId}))
  `)) as unknown as Booking[];
}

export async function dayBlocks(clubId: string, date: string): Promise<(Block & { id: string; closure: boolean })[]> {
  return (await db()`
    select id, to_char(start_time, 'HH24:MI') as start_time, to_char(end_time, 'HH24:MI') as end_time, start_tee, reason, closure
    from blocks where club_id = ${clubId} and play_date = ${date} order by start_time`) as unknown as (Block & {
    id: string;
    closure: boolean;
  })[];
}

export async function clubMembers(clubId: string, includeInactive = false): Promise<Member[]> {
  return (await db()`
    select *, to_char(joined_on, 'YYYY-MM-DD') as joined_on, null as photo from members
    where club_id = ${clubId} ${includeInactive ? db()`and not play_guest` : db()`and active`}
    order by name`) as unknown as Member[];
}

/** How many live bookings each member already plays in on a date. */
export async function memberDayCounts(clubId: string, date: string, memberIds: string[]) {
  if (!memberIds.length) return new Map<string, number>();
  const rows = await db()`
    select p.member_id, count(*)::int as n from booking_players p join bookings b on b.id = p.booking_id
    where b.club_id = ${clubId} and b.play_date = ${date} and b.status <> 'cancelled'
      and p.member_id in ${db()(memberIds)}
    group by p.member_id`;
  return new Map(rows.map((r) => [r.member_id as string, r.n as number]));
}

export async function upcomingMadeBy(clubId: string, memberId: string, today: string) {
  const [r] = await db()`
    select count(*)::int as n from bookings
    where club_id = ${clubId} and booked_by = ${memberId} and status <> 'cancelled' and play_date >= ${today}`;
  return r.n as number;
}
