import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { db } from "./db";
import { currentMember, getClubOr404, type Club, type Member } from "./data";
import { readSession } from "./session";
import { clubNow } from "./time";
import { can, playOnly } from "./permissions";
import { coachPayout, monthEnd, normalizeExtras, type ExtrasSettings, type Hours } from "./extras";

export type Visitor = { id: string; club_id: string; name: string; phone: string; active: boolean };

export type Coach = {
  id: string;
  name: string;
  phone: string | null;
  member_id: string | null;
  visitor_id: string | null;
  about: string | null;
  lesson_minutes: number;
  lesson_fee: number;
  pay_mode: "percent" | "fixed";
  lesson_share: number;
  session_mode: "percent" | "fixed";
  session_share: number;
  active: boolean;
};

export type Lesson = {
  id: string;
  coach_id: string;
  coach_name: string;
  lesson_date: string;
  start_time: string;
  minutes: number;
  member_id: string | null;
  visitor_id: string | null;
  client_name: string;
  client_phone: string;
  fee: number;
  status: "booked" | "cancelled";
  late_cancel: boolean;
  charge_id: string | null;
  fee_id: string | null;
};

export type Batch = {
  id: string;
  name: string;
  coach_id: string | null;
  coach_name: string | null;
  level: string;
  days: number[];
  start_time: string;
  end_time: string;
  start_date: string;
  end_date: string;
  capacity: number;
  fee: number;
  fee_mode: "term" | "monthly";
  active: boolean;
  enrolled: number;
};

export type Enrolment = {
  id: string;
  batch_id: string;
  member_id: string | null;
  visitor_id: string | null;
  student_name: string;
  birth_year: number | null;
  status: "active" | "left";
  note: string | null;
  rating: number | null;
  created_at: string;
  parent_name: string | null;
  parent_phone: string | null;
};

export const clubExtras = cache(async (clubId: string): Promise<ExtrasSettings> => {
  const [r] = await db()`select extras from clubs where id = ${clubId}`;
  return normalizeExtras(r?.extras);
});

export const currentVisitor = cache(async (slug: string): Promise<Visitor | null> => {
  const club = await getClubOr404(slug);
  const s = await readSession();
  if (!s?.visitorId || s.clubId !== club.id) return null;
  const [v] = await db()`select * from visitors where id = ${s.visitorId} and club_id = ${club.id} and active`;
  return (v as unknown as Visitor) ?? null;
});

export type ClubUser = {
  club: Club;
  member: Member | null;
  visitor: Visitor | null;
  now: ReturnType<typeof clubNow>;
  extras: ExtrasSettings;
};

/** A signed-in member or non-member (visitor). Pages that visitors may use call this; everything else uses requireMember. */
export async function requireClubUser(slug: string): Promise<ClubUser> {
  const { club, member } = await currentMember(slug);
  const visitor = member ? null : await currentVisitor(slug);
  if (!member && !visitor) redirect(`/${slug}/login`);
  if (playOnly(club, member)) redirect(`/${slug}/play`); // guests, and members of a Play-only club, only reach Play
  return { club, member, visitor, now: clubNow(club.timezone), extras: await clubExtras(club.id) };
}

/** The coach record of the signed-in person, if they are a coach. */
export async function coachOf(clubId: string, who: { member: Member | null; visitor: Visitor | null }): Promise<Coach | null> {
  const id = who.member?.id ?? who.visitor?.id;
  if (!id) return null;
  const [c] = who.member
    ? await db()`select * from coaches where club_id = ${clubId} and member_id = ${id} and active limit 1`
    : await db()`select * from coaches where club_id = ${clubId} and visitor_id = ${id} and active limit 1`;
  return (c as unknown as Coach) ?? null;
}

/** May this person run the given coach's calendar (the coach themself, or academy staff)? */
export async function canRunCoach(u: ClubUser, coachId: string) {
  if (u.member && can(u.member, "academy")) return true;
  const mine = await coachOf(u.club.id, u);
  return mine?.id === coachId;
}

export async function listCoaches(clubId: string, all = false): Promise<Coach[]> {
  return (await db()`select * from coaches where club_id = ${clubId} ${all ? db()`` : db()`and active`} order by active desc, name`) as unknown as Coach[];
}

export async function getCoach(clubId: string, id: string): Promise<Coach | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const [c] = await db()`select * from coaches where club_id = ${clubId} and id = ${id}`;
  return (c as unknown as Coach) ?? null;
}

export async function coachHours(coachId: string): Promise<(Hours & { id: string })[]> {
  return (await db()`
    select id, weekday, to_char(start_time, 'HH24:MI') as start_time, to_char(end_time, 'HH24:MI') as end_time
    from coach_hours where coach_id = ${coachId} order by (weekday + 6) % 7, start_time`) as unknown as (Hours & { id: string })[];
}

const lessonSelect = (where: ReturnType<ReturnType<typeof db>>) => db()`
  select l.id, l.coach_id, c.name as coach_name, to_char(l.lesson_date, 'YYYY-MM-DD') as lesson_date,
         to_char(l.start_time, 'HH24:MI') as start_time, l.minutes, l.member_id, l.visitor_id,
         coalesce(m.name, v.name) as client_name, coalesce(m.phone, v.phone) as client_phone,
         l.fee, l.status, l.late_cancel, l.charge_id, l.fee_id
  from lessons l join coaches c on c.id = l.coach_id
  left join members m on m.id = l.member_id left join visitors v on v.id = l.visitor_id
  where ${where}
  order by l.lesson_date, l.start_time`;

export async function coachLessons(coachId: string, from: string, to: string, includeCancelled = false): Promise<Lesson[]> {
  return (await lessonSelect(db()`l.coach_id = ${coachId} and l.lesson_date between ${from} and ${to}
    ${includeCancelled ? db()`` : db()`and l.status = 'booked'`}`)) as unknown as Lesson[];
}

export async function myLessons(clubId: string, who: { member: Member | null; visitor: Visitor | null }, from: string): Promise<Lesson[]> {
  const cond = who.member ? db()`l.member_id = ${who.member.id}` : db()`l.visitor_id = ${who.visitor!.id}`;
  return (await lessonSelect(db()`l.club_id = ${clubId} and ${cond} and l.status = 'booked' and l.lesson_date >= ${from}`)) as unknown as Lesson[];
}

export async function getLesson(clubId: string, id: string): Promise<Lesson | null> {
  const [l] = await lessonSelect(db()`l.club_id = ${clubId} and l.id = ${id}`);
  return (l as unknown as Lesson) ?? null;
}

const batchSelect = (where: ReturnType<ReturnType<typeof db>>) => db()`
  select b.id, b.name, b.coach_id, c.name as coach_name, b.level, b.days,
         to_char(b.start_time, 'HH24:MI') as start_time, to_char(b.end_time, 'HH24:MI') as end_time,
         to_char(b.start_date, 'YYYY-MM-DD') as start_date, to_char(b.end_date, 'YYYY-MM-DD') as end_date,
         b.capacity, b.fee, b.fee_mode, b.active,
         (select count(*)::int from enrolments e where e.batch_id = b.id and e.status = 'active') as enrolled
  from batches b left join coaches c on c.id = b.coach_id
  where ${where}
  order by b.start_date, b.start_time, b.name`;

export async function listBatches(clubId: string, opts: { openFrom?: string; coachId?: string; all?: boolean } = {}): Promise<Batch[]> {
  return (await batchSelect(db()`b.club_id = ${clubId}
    ${opts.all ? db()`` : db()`and b.active`}
    ${opts.openFrom ? db()`and b.end_date >= ${opts.openFrom}` : db()``}
    ${opts.coachId ? db()`and b.coach_id = ${opts.coachId}` : db()``}`)) as unknown as Batch[];
}

export async function getBatch(clubId: string, id: string): Promise<Batch | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const [b] = await batchSelect(db()`b.club_id = ${clubId} and b.id = ${id}`);
  return (b as unknown as Batch) ?? null;
}

const enrolmentSelect = (where: ReturnType<ReturnType<typeof db>>) => db()`
  select e.id, e.batch_id, e.member_id, e.visitor_id, e.student_name, e.birth_year, e.status, e.note, e.rating,
         to_char(e.created_at, 'YYYY-MM-DD') as created_at,
         coalesce(h.name, v.name) as parent_name, coalesce(h.phone, v.phone) as parent_phone
  from enrolments e
  left join members m on m.id = e.member_id
  left join members h on h.id = m.family_of
  left join visitors v on v.id = e.visitor_id
  where ${where}
  order by e.student_name`;

export async function batchEnrolments(batchId: string, activeOnly = true): Promise<Enrolment[]> {
  return (await enrolmentSelect(
    db()`e.batch_id = ${batchId} ${activeOnly ? db()`and e.status = 'active'` : db()``}`,
  )) as unknown as Enrolment[];
}

/** Enrolments the signed-in person can see: their own and their family's, or their children's (visitors). */
export async function myEnrolments(clubId: string, who: { member: Member | null; visitor: Visitor | null }): Promise<Enrolment[]> {
  if (who.visitor) return (await enrolmentSelect(db()`e.club_id = ${clubId} and e.visitor_id = ${who.visitor.id}`)) as unknown as Enrolment[];
  const head = who.member!.family_of ?? who.member!.id;
  return (await enrolmentSelect(db()`e.club_id = ${clubId} and (m.id = ${head} or m.family_of = ${head})`)) as unknown as Enrolment[];
}

export async function attendanceFor(enrolmentIds: string[]) {
  if (!enrolmentIds.length) return [];
  return (await db()`
    select enrolment_id, to_char(session_date, 'YYYY-MM-DD') as session_date, present
    from attendance where enrolment_id in ${db()(enrolmentIds)} order by session_date`) as unknown as {
    enrolment_id: string;
    session_date: string;
    present: boolean;
  }[];
}

/** Family members a member can enrol (themself and everyone on the same account). */
export async function familyOf(clubId: string, m: Member) {
  const head = m.family_of ?? m.id;
  return (await db()`select id, name from members where club_id = ${clubId} and active and (id = ${head} or family_of = ${head})
    order by id = ${m.id} desc, name`) as unknown as { id: string; name: string }[];
}

export type VisitorFee = {
  id: string;
  visitor_id: string;
  visitor_name: string;
  visitor_phone: string;
  kind: "lesson" | "academy";
  description: string;
  amount: number;
  gst: number;
  total: number;
  status: "due" | "paid" | "void" | "refund";
  method: string | null;
  created_at: string;
};

export async function visitorFees(clubId: string, visitorId?: string, statuses?: VisitorFee["status"][]): Promise<VisitorFee[]> {
  return (await db()`
    select f.id, f.visitor_id, v.name as visitor_name, v.phone as visitor_phone, f.kind, f.description, f.amount, f.gst, f.total,
           f.status, f.method, to_char(f.created_at, 'YYYY-MM-DD') as created_at
    from visitor_fees f join visitors v on v.id = f.visitor_id
    where f.club_id = ${clubId}
      ${visitorId ? db()`and f.visitor_id = ${visitorId}` : db()``}
      ${statuses ? db()`and f.status in ${db()(statuses)}` : db()``}
    order by f.created_at desc`) as unknown as VisitorFee[];
}

export type Notice = {
  id: string;
  title: string;
  body: string;
  has_image: boolean;
  pinned: boolean;
  expires_on: string | null;
  sent_to: string | null;
  created_at: string;
  created_by_name: string | null;
};

export async function listNotices(clubId: string): Promise<Notice[]> {
  return (await db()`
    select n.id, n.title, n.body, n.image is not null as has_image, n.pinned,
           to_char(n.expires_on, 'YYYY-MM-DD') as expires_on, n.sent_to, n.created_at::text as created_at, m.name as created_by_name
    from notices n left join members m on m.id = n.created_by
    where n.club_id = ${clubId} order by n.pinned desc, n.created_at desc limit 100`) as unknown as Notice[];
}

export type RangeBooking = {
  id: string;
  play_date: string;
  start_time: string;
  bay: number;
  buckets: number;
  member_id: string | null;
  name: string;
  phone: string | null;
  amount: number;
  paid: boolean;
  charge_id: string | null;
};

export async function rangeDay(clubId: string, date: string): Promise<RangeBooking[]> {
  return (await db()`
    select r.id, to_char(r.play_date, 'YYYY-MM-DD') as play_date, to_char(r.start_time, 'HH24:MI') as start_time, r.bay, r.buckets,
           r.member_id, coalesce(m.name, r.guest_name) as name, coalesce(m.phone, r.guest_phone) as phone, r.amount, r.paid, r.charge_id
    from range_bookings r left join members m on m.id = r.member_id
    where r.club_id = ${clubId} and r.play_date = ${date} and r.status = 'booked'
    order by r.start_time, r.bay`) as unknown as RangeBooking[];
}

export async function myRange(clubId: string, memberId: string, from: string): Promise<RangeBooking[]> {
  return (await db()`
    select r.id, to_char(r.play_date, 'YYYY-MM-DD') as play_date, to_char(r.start_time, 'HH24:MI') as start_time, r.bay, r.buckets,
           r.member_id, m.name, m.phone, r.amount, r.paid, r.charge_id
    from range_bookings r join members m on m.id = r.member_id
    where r.club_id = ${clubId} and r.member_id = ${memberId} and r.status = 'booked' and r.play_date >= ${from}
    order by r.play_date, r.start_time`) as unknown as RangeBooking[];
}

/** Everything a coach earned in a month (lessons up to today, sessions taken, academy fees billed). */
export async function coachStatements(club: Club, month: string, today: string) {
  const from = `${month}-01`;
  const end = monthEnd(month);
  const upto = end < today ? end : today;
  const [coaches, lessons, sessions, fees] = await Promise.all([
    listCoaches(club.id, true),
    db()`
      select l.coach_id, to_char(l.lesson_date, 'YYYY-MM-DD') as date, to_char(l.start_time, 'HH24:MI') as time,
             coalesce(m.name, v.name) as client, l.fee, l.status
      from lessons l left join members m on m.id = l.member_id left join visitors v on v.id = l.visitor_id
      where l.club_id = ${club.id} and l.lesson_date between ${from} and ${upto}
        and (l.status = 'booked' or (l.late_cancel and (
          (l.charge_id is not null and not exists (select 1 from charges x where x.credit_for = l.charge_id))
          or exists (select 1 from visitor_fees f where f.id = l.fee_id and f.status in ('due', 'paid')))))
      order by l.lesson_date, l.start_time`,
    db()`
      select distinct b.coach_id, b.name as batch, to_char(a.session_date, 'YYYY-MM-DD') as date
      from attendance a join enrolments e on e.id = a.enrolment_id join batches b on b.id = e.batch_id
      where a.club_id = ${club.id} and a.session_date between ${from} and ${end} and b.coach_id is not null
      order by date`,
    db()`
      select b.coach_id, sum(f.amount)::int as total
      from academy_fees f join enrolments e on e.id = f.enrolment_id join batches b on b.id = e.batch_id
      where f.club_id = ${club.id} and b.coach_id is not null
        and (f.created_at at time zone ${club.timezone})::date between ${from} and ${end}
        and not exists (select 1 from charges x where x.credit_for = f.charge_id)
        and not exists (select 1 from visitor_fees vf where vf.id = f.fee_id and vf.status = 'void')
      group by b.coach_id`,
  ]);
  return coaches
    .map((c) => {
      const ls = lessons.filter((l) => l.coach_id === c.id) as unknown as { date: string; time: string; client: string; fee: number; status: string }[];
      const ss = sessions.filter((s) => s.coach_id === c.id) as unknown as { batch: string; date: string }[];
      const af = (fees.find((f) => f.coach_id === c.id)?.total as number) ?? 0;
      return { coach: c, lessons: ls, sessions: ss, pay: coachPayout(c, ls.map((l) => l.fee), ss.length, af) };
    })
    .filter((s) => s.coach.active || s.pay.total > 0 || s.lessons.length || s.sessions.length);
}
