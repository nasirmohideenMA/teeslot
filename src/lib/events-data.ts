import "server-only";
import { db } from "./db";
import { formatTime } from "./time";

export type ClubEvent = {
  id: string;
  title: string;
  description: string;
  event_date: string;
  start_time: string | null; // null = time not fixed yet
  end_time: string | null;
  venue: string | null;
  capacity: number;
  price_member: number;
  price_family: number;
  price_guest: number;
  rsvp_by: string;
  status: "open" | "cancelled";
  taken: number; // people going
};

export type Rsvp = {
  id: string;
  event_id: string;
  member_id: string;
  member_name: string;
  phone: string;
  family: { id: string; name: string }[];
  guests: string[];
  people: number;
  amount: number;
  pay: "bill" | "online";
  charge_id: string | null;
  charge_total: number | null;
  status: "going" | "cancelled";
  created_at: string;
};

const eventSelect = (where: ReturnType<ReturnType<typeof db>>) => db()`
  select e.id, e.title, e.description, to_char(e.event_date, 'YYYY-MM-DD') as event_date,
         to_char(e.start_time, 'HH24:MI') as start_time, to_char(e.end_time, 'HH24:MI') as end_time, e.venue,
         e.capacity, e.price_member, e.price_family, e.price_guest, to_char(e.rsvp_by, 'YYYY-MM-DD') as rsvp_by, e.status,
         coalesce((select sum(r.people) from event_rsvps r where r.event_id = e.id and r.status = 'going'), 0)::int as taken
  from events e where ${where}
  order by e.event_date, e.start_time nulls first`;

export async function upcomingEvents(clubId: string, today: string, includeCancelled = false): Promise<ClubEvent[]> {
  return (await eventSelect(
    db()`e.club_id = ${clubId} and e.event_date >= ${today} ${includeCancelled ? db()`` : db()`and e.status = 'open'`}`,
  )) as unknown as ClubEvent[];
}

export async function pastEvents(clubId: string, today: string, limit = 10): Promise<ClubEvent[]> {
  const rows = (await eventSelect(db()`e.club_id = ${clubId} and e.event_date < ${today}`)) as unknown as ClubEvent[];
  return rows.reverse().slice(0, limit);
}

export async function getEvent(clubId: string, id: string): Promise<ClubEvent | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const [e] = await eventSelect(db()`e.club_id = ${clubId} and e.id = ${id}`);
  return (e as unknown as ClubEvent) ?? null;
}

const rsvpSelect = (where: ReturnType<ReturnType<typeof db>>) => db()`
  select r.id, r.event_id, r.member_id, m.name as member_name, m.phone, r.guests, r.people, r.amount, r.pay, r.charge_id,
         c.total as charge_total, r.status, r.created_at::text as created_at,
         coalesce((select json_agg(json_build_object('id', f.id, 'name', f.name) order by f.name)
                   from members f where f.id = any(r.family_ids)), '[]') as family
  from event_rsvps r join members m on m.id = r.member_id left join charges c on c.id = r.charge_id
  where ${where}
  order by m.name`;

export async function eventRsvps(eventId: string): Promise<Rsvp[]> {
  return (await rsvpSelect(db()`r.event_id = ${eventId} and r.status = 'going'`)) as unknown as Rsvp[];
}

/** The member's reply, or the reply that brings them along as family. */
export async function myRsvp(eventId: string, memberId: string): Promise<Rsvp | null> {
  const [r] = await rsvpSelect(
    db()`r.event_id = ${eventId} and r.status = 'going' and (r.member_id = ${memberId} or ${memberId} = any(r.family_ids))`,
  );
  return (r as unknown as Rsvp) ?? null;
}

/** Event ids the member is going to (themself or as family). */
export async function myEventIds(clubId: string, memberId: string): Promise<Set<string>> {
  const rows = await db()`
    select event_id from event_rsvps
    where club_id = ${clubId} and status = 'going' and (member_id = ${memberId} or ${memberId} = any(family_ids))`;
  return new Set(rows.map((r) => r.event_id as string));
}

/** The member's family on the same account, not counting the member. */
export async function familyOf(clubId: string, member: { id: string; family_of: string | null }) {
  const head = member.family_of ?? member.id;
  return (await db()`
    select id, name from members
    where club_id = ${clubId} and active and (id = ${head} or family_of = ${head}) and id <> ${member.id}
    order by name`) as unknown as { id: string; name: string }[];
}

/** ", 7:00 PM" or "" when the time is not fixed yet: put straight after the date. */
export const atTime = (e: Pick<ClubEvent, "start_time">) => (e.start_time ? `, ${formatTime(e.start_time)}` : "");
