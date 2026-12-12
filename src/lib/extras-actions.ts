"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "./db";
import { getClubOr404, requireMember, requirePermission, type Club } from "./data";
import { can } from "./permissions";
import { setSession } from "./session";
import { verifyCode } from "./otp";
import { addCharge, accountOf, creditCharge } from "./ledger";
import { notify } from "./notify";
import { createOrder, razorpayEnabled, verifySignature } from "./razorpay";
import { formatDate, formatTime } from "./time";
import { cleanPhone, type FormState } from "./actions";
import {
  addDays,
  batchSessions,
  isDate,
  isTime,
  lessonCancel,
  lessonDates,
  lessonSlots,
  minutesFromNow,
  normalizeExtras,
  NOTICE_IMAGE_MAX,
  parseRupees,
  rangePrice,
  rangeSlots,
  toMin,
  type ExtrasSettings,
} from "./extras";
import {
  canRunCoach,
  clubExtras,
  coachHours,
  coachLessons,
  getBatch,
  getCoach,
  getLesson,
  requireClubUser,
  type ClubUser,
} from "./extras-data";
import { addVisitorFee, billEnrolment } from "./extras-billing";
import { runExtrasJobs } from "./jobs/extras";

const str = (form: FormData, k: string) => String(form.get(k) ?? "").trim();
const uuid = (s: string) => /^[0-9a-f-]{36}$/.test(s);

function done(slug: string, ok: string): FormState {
  revalidatePath(`/${slug}`, "layout");
  return { ok };
}

/** Academy staff, or a staff member who records desk payments. */
async function requireDesk(slug: string) {
  const r = await requireMember(slug);
  if (!can(r.member, "academy") && !can(r.member, "billing")) redirect(`/${slug}`);
  return r;
}

// ---------- non-member sign-up ----------

/** Step 1 of signing up as a non-member: check the name and number, then ask for the code. */
export async function joinRequest(slug: string, _: FormState, form: FormData): Promise<FormState> {
  const club = await getClubOr404(slug);
  const phone = await cleanPhone(str(form, "phone"));
  if (!str(form, "name")) return { error: "Enter your name." };
  if (phone.length !== 10) return { error: "Enter your 10 digit mobile number." };
  const [m] = await db()`select 1 from members where club_id = ${club.id} and phone = ${phone} and active`;
  if (m) return { error: "This number belongs to a club member. Please use Sign in instead." };
  return { step: "code", phone };
}

/** Step 2: check the code, then create (or reuse) the non-member login and sign in. */
export async function joinVerify(slug: string, _: FormState, form: FormData): Promise<FormState> {
  const club = await getClubOr404(slug);
  const phone = await cleanPhone(str(form, "phone"));
  const name = str(form, "name");
  if (!(await verifyCode(phone, str(form, "code")))) return { step: "code", phone, error: "That code is not right." };
  const [m] = await db()`select 1 from members where club_id = ${club.id} and phone = ${phone} and active`;
  if (m) return { error: "This number belongs to a club member. Please use Sign in instead." };
  const [v] = await db()`
    insert into visitors (club_id, name, phone) values (${club.id}, ${name}, ${phone})
    on conflict (club_id, phone) do update set active = true returning id, active`;
  await setSession({ memberId: "", clubId: club.id, visitorId: v.id });
  redirect(`/${slug}/club`);
}

/** Desk adds a non-member login (a parent or lesson client) by name and mobile. */
export async function addVisitor(slug: string, _: FormState, form: FormData): Promise<FormState> {
  const { club } = await requireDesk(slug);
  const phone = await cleanPhone(str(form, "phone"));
  const name = str(form, "name");
  if (!name || phone.length !== 10) return { error: "Enter a name and a 10 digit mobile number." };
  const [m] = await db()`select 1 from members where club_id = ${club.id} and phone = ${phone}`;
  if (m) return { error: "This number is on the member list already." };
  await db()`insert into visitors (club_id, name, phone) values (${club.id}, ${name}, ${phone})
    on conflict (club_id, phone) do update set name = excluded.name, active = true`;
  return done(slug, `${name} can now sign in with ${phone}.`);
}

export async function setVisitorActive(slug: string, visitorId: string, active: boolean) {
  const { club } = await requireDesk(slug);
  await db()`update visitors set active = ${active} where id = ${visitorId} and club_id = ${club.id}`;
  revalidatePath(`/${slug}/club/visitors`);
}

// ---------- settings ----------

export async function saveExtras(slug: string, _: FormState, form: FormData): Promise<FormState> {
  const { club } = await requireMember(slug, ["admin"]);
  const num = (k: string) => Number(form.get(k));
  const [row] = await db()`select extras from clubs where id = ${club.id}`;
  const cur = normalizeExtras(row?.extras);
  const e: ExtrasSettings = normalizeExtras({
    ...cur,
    lessonCancelHours: num("lessonCancelHours"),
    lateCancelCharged: form.get("lateCancelCharged") === "on",
    lessonWindowDays: num("lessonWindowDays"),
    range: {
      bays: num("bays"),
      slotMin: num("slotMin"),
      open: str(form, "open"),
      close: str(form, "close"),
      slotPrice: num("slotPrice"),
      bucketPrice: num("bucketPrice"),
      maxBuckets: num("maxBuckets"),
      windowDays: num("rangeWindowDays"),
    },
  });
  const r = e.range;
  const whole = [e.lessonCancelHours, e.lessonWindowDays, r.bays, r.slotMin, r.maxBuckets, r.windowDays];
  if (whole.some((n) => !Number.isInteger(n) || n < 0) || e.lessonWindowDays < 1 || r.windowDays < 1)
    return { error: "Please check the numbers: they must be whole numbers, 0 or more." };
  if ([r.slotPrice, r.bucketPrice].some((n) => !Number.isFinite(n) || n < 0)) return { error: "Prices cannot be negative." };
  if (!isTime(r.open) || !isTime(r.close) || toMin(r.close) <= toMin(r.open)) return { error: "Range closing time must be after opening time." };
  if (r.bays > 0 && r.slotMin < 10) return { error: "A range slot must be at least 10 minutes." };
  await db()`update clubs set extras = ${db().json(e as never)} where id = ${club.id}`;
  return done(slug, "Saved.");
}

// ---------- coaches ----------

/** Link a coach to a login: their member record if they are on the member list, otherwise a non-member login. */
async function coachLogin(club: Club, name: string, phone: string) {
  if (phone.length !== 10) return { memberId: null, visitorId: null };
  const [m] = await db()`select id from members where club_id = ${club.id} and phone = ${phone}`;
  if (m) return { memberId: m.id as string, visitorId: null };
  const [v] = await db()`insert into visitors (club_id, name, phone) values (${club.id}, ${name}, ${phone})
    on conflict (club_id, phone) do update set active = true returning id`;
  return { memberId: null, visitorId: v.id as string };
}

export async function saveCoach(slug: string, coachId: string | null, _: FormState, form: FormData): Promise<FormState> {
  const { club } = await requirePermission(slug, "academy");
  const name = str(form, "name");
  const phoneRaw = str(form, "phone");
  const phone = phoneRaw ? await cleanPhone(phoneRaw) : "";
  const minutes = Number(form.get("lessonMinutes"));
  const fee = parseRupees(str(form, "lessonFee") || "0");
  const payMode = str(form, "payMode") === "fixed" ? "fixed" : "percent";
  const sessionMode = str(form, "sessionMode") === "percent" ? "percent" : "fixed";
  const share = (mode: string, raw: string) => (mode === "percent" ? Number(raw || 0) : parseRupees(raw || "0"));
  const lessonShare = share(payMode, str(form, "lessonShare"));
  const sessionShare = share(sessionMode, str(form, "sessionShare"));
  if (!name) return { error: "Enter the coach's name." };
  if (phoneRaw && phone.length !== 10) return { error: "Enter a 10 digit mobile number, or leave it empty." };
  if (!Number.isInteger(minutes) || minutes < 15 || minutes > 240) return { error: "Lesson length must be 15 to 240 minutes." };
  if (Number.isNaN(fee)) return { error: "Enter the lesson fee in rupees." };
  if ([lessonShare, sessionShare].some((n) => !Number.isInteger(n) || n < 0)) return { error: "Enter the coach's share as a whole percent or a rupee amount." };
  if ((payMode === "percent" && lessonShare > 100) || (sessionMode === "percent" && sessionShare > 100)) return { error: "A percent share cannot be more than 100." };
  const login = await coachLogin(club, name, phone);
  const vals = {
    name,
    phone: phone || null,
    member_id: login.memberId,
    visitor_id: login.visitorId,
    about: str(form, "about") || null,
    lesson_minutes: minutes,
    lesson_fee: fee,
    pay_mode: payMode,
    lesson_share: lessonShare,
    session_mode: sessionMode,
    session_share: sessionShare,
    active: coachId ? form.get("active") === "on" : true,
  };
  if (coachId) {
    await db()`update coaches set ${db()(vals)} where id = ${coachId} and club_id = ${club.id}`;
    return done(slug, "Coach saved.");
  }
  const [c] = await db()`insert into coaches ${db()({ club_id: club.id, ...vals })} returning id`;
  revalidatePath(`/${slug}`, "layout");
  redirect(`/${slug}/club/coach?coach=${c.id}`);
}

/** Weekly hours for lessons: up to two blocks per weekday. */
export async function saveHours(slug: string, coachId: string, _: FormState, form: FormData): Promise<FormState> {
  const u = await requireClubUser(slug);
  if (!(await canRunCoach(u, coachId))) return { error: "Not allowed." };
  const rows: { weekday: number; start: string; end: string }[] = [];
  for (let d = 0; d < 7; d++) {
    for (const n of ["", "2"]) {
      const start = str(form, `start${n}_${d}`);
      const end = str(form, `end${n}_${d}`);
      if (!start && !end) continue;
      if (!isTime(start) || !isTime(end) || end <= start) return { error: "Check the times: each end time must be after its start time." };
      rows.push({ weekday: d, start, end });
    }
  }
  await db().begin(async (tx) => {
    await tx`delete from coach_hours where coach_id = ${coachId} and club_id = ${u.club.id}`;
    for (const r of rows)
      await tx`insert into coach_hours (club_id, coach_id, weekday, start_time, end_time) values (${u.club.id}, ${coachId}, ${r.weekday}, ${r.start}, ${r.end})`;
  });
  return done(slug, "Weekly hours saved.");
}

// ---------- lessons ----------

export async function bookLesson(slug: string, coachId: string, date: string, time: string, _: FormState, form: FormData): Promise<FormState> {
  const u = await requireClubUser(slug);
  const { club, member, visitor, now, extras } = u;
  const coach = await getCoach(club.id, coachId);
  if (!coach || !coach.active) return { error: "This coach is not taking lessons." };
  if (!lessonDates(extras, now.date).includes(date)) return { error: "Pick a day within the booking window." };
  const busy = await coachLessons(coach.id, date, date);
  const free = lessonSlots(await coachHours(coach.id), date, coach.lesson_minutes, busy, now);
  if (!free.includes(time)) return { error: "Sorry, this time has just been taken. Pick another." };
  const label = `Lesson with ${coach.name}, ${formatDate(date)} ${formatTime(time)}`;
  let id: string;
  try {
    id = await db().begin(async (tx) => {
      const [l] = await tx`
        insert into lessons (club_id, coach_id, lesson_date, start_time, minutes, member_id, visitor_id, fee, notes, made_by)
        values (${club.id}, ${coach.id}, ${date}, ${time}, ${coach.lesson_minutes}, ${member?.id ?? null}, ${visitor?.id ?? null},
                ${coach.lesson_fee}, ${str(form, "notes") || null}, ${member?.id ?? visitor!.id})
        returning id`;
      if (coach.lesson_fee > 0) {
        if (member) {
          const chargeId = await addCharge(tx, club, now.date, {
            accountId: accountOf(member), memberId: member.id, kind: "lesson", description: label, amount: coach.lesson_fee, dueDate: date,
          });
          await tx`update lessons set charge_id = ${chargeId} where id = ${l.id}`;
        } else {
          const feeId = await addVisitorFee(tx, club, { visitorId: visitor!.id, kind: "lesson", description: label, amount: coach.lesson_fee });
          await tx`update lessons set fee_id = ${feeId} where id = ${l.id}`;
        }
      }
      await notify(
        {
          clubId: club.id,
          memberId: coach.member_id,
          phone: coach.member_id ? undefined : (coach.phone ?? undefined),
          kind: "lesson_booked",
          body: `New lesson: ${member?.name ?? visitor!.name} on ${formatDate(date, "long")} at ${formatTime(time)} (${coach.lesson_minutes} min).`,
        },
        tx,
      );
      return l.id as string;
    });
  } catch (e) {
    if ((e as { code?: string }).code === "23505") return { error: "Sorry, this time has just been taken. Pick another." };
    throw e;
  }
  revalidatePath(`/${slug}`, "layout");
  redirect(`/${slug}/club/lessons?booked=${id}`);
}

/**
 * Cancel a lesson. The member or non-member who booked it can cancel until it starts; inside the club's cutoff
 * the fee stays if the club charges late cancellations. The coach or academy staff can cancel any time, and
 * can waive the fee.
 */
export async function cancelLesson(slug: string, lessonId: string, waive: boolean): Promise<FormState> {
  const u = await requireClubUser(slug);
  const { club, member, visitor, now, extras } = u;
  const l = await getLesson(club.id, lessonId);
  if (!l || l.status !== "booked") return { error: "Lesson not found." };
  const mine = (member && l.member_id === member.id) || (visitor && l.visitor_id === visitor.id);
  const runner = await canRunCoach(u, l.coach_id);
  if (!mine && !runner) return { error: "Not allowed." };
  const rule = lessonCancel(extras, now, l.lesson_date, l.start_time);
  if (!rule.allowed && !runner) return { error: "This lesson has already started. Please talk to the coach." };
  const charged = rule.late && extras.lateCancelCharged && !(runner && waive);
  await db().begin(async (tx) => {
    await tx`update lessons set status = 'cancelled', cancelled_at = now(), late_cancel = ${rule.late} where id = ${l.id}`;
    if (!charged) {
      if (l.charge_id) await creditCharge(tx, club, now.date, l.charge_id, "Lesson cancelled", member?.id);
      if (l.fee_id)
        await tx`update visitor_fees set status = case when status = 'paid' then 'refund' else 'void' end
          where id = ${l.fee_id} and status in ('due', 'paid')`;
    }
    const when = `${formatDate(l.lesson_date, "long")} at ${formatTime(l.start_time)}`;
    if (mine) {
      const [c] = await tx`select member_id, phone from coaches where id = ${l.coach_id}`;
      await notify({ clubId: club.id, memberId: c.member_id, phone: c.member_id ? undefined : c.phone, kind: "lesson_cancelled",
        body: `Lesson cancelled: ${l.client_name} on ${when}.` }, tx);
    } else {
      await notify({ clubId: club.id, memberId: l.member_id, phone: l.member_id ? undefined : l.client_phone, kind: "lesson_cancelled",
        body: `Your lesson with ${l.coach_name} on ${when} has been cancelled.${charged ? "" : " You will not be charged."}` }, tx);
    }
  });
  revalidatePath(`/${slug}`, "layout");
  return { ok: charged ? "Lesson cancelled. As it was cancelled late, the fee still applies." : "Lesson cancelled. You will not be charged." };
}

// ---------- academy ----------

export async function saveBatch(slug: string, batchId: string | null, _: FormState, form: FormData): Promise<FormState> {
  const { club } = await requirePermission(slug, "academy");
  const days = form.getAll("days").map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
  const vals = {
    name: str(form, "name"),
    coach_id: str(form, "coachId") || null,
    level: str(form, "level") || "Juniors",
    days,
    start_time: str(form, "startTime"),
    end_time: str(form, "endTime"),
    start_date: str(form, "startDate"),
    end_date: str(form, "endDate"),
    capacity: Number(form.get("capacity")),
    fee: parseRupees(str(form, "fee") || "0"),
    fee_mode: str(form, "feeMode") === "monthly" ? "monthly" : "term",
    active: batchId ? form.get("active") === "on" : true,
  };
  if (!vals.name) return { error: "Give the batch a name, e.g. Juniors Saturday." };
  if (!days.length) return { error: "Tick the days the batch meets." };
  if (!isTime(vals.start_time) || !isTime(vals.end_time) || vals.end_time <= vals.start_time) return { error: "Check the times: the end must be after the start." };
  if (!isDate(vals.start_date) || !isDate(vals.end_date) || vals.end_date < vals.start_date) return { error: "Check the dates: the term must end after it starts." };
  if (!Number.isInteger(vals.capacity) || vals.capacity < 1) return { error: "Capacity must be at least 1." };
  if (Number.isNaN(vals.fee)) return { error: "Enter the fee in rupees." };
  if (vals.coach_id && !(await getCoach(club.id, vals.coach_id))) return { error: "Coach not found." };
  if (batchId) {
    await db()`update batches set ${db()(vals)} where id = ${batchId} and club_id = ${club.id}`;
    return done(slug, "Batch saved.");
  }
  await db()`insert into batches ${db()({ club_id: club.id, ...vals })}`;
  return done(slug, "Batch added.");
}

/** Members enrol themselves or a family member; non-members enrol their child by name. */
export async function enrol(slug: string, batchId: string, _: FormState, form: FormData): Promise<FormState> {
  const { club, member, visitor, now } = await requireClubUser(slug);
  const b = await getBatch(club.id, batchId);
  if (!b || !b.active || b.end_date < now.date) return { error: "This batch is not open." };
  let memberId: string | null = null;
  let studentName = "";
  let birthYear: number | null = null;
  if (member) {
    memberId = str(form, "memberId") || member.id;
    const head = accountOf(member);
    const [s] = await db()`select id, name from members where id = ${uuid(memberId) ? memberId : null} and club_id = ${club.id} and active
      and (id = ${head} or family_of = ${head})`;
    if (!s) return { error: "You can enrol yourself or a family member on your account." };
    studentName = s.name;
  } else {
    studentName = str(form, "studentName");
    birthYear = Number(form.get("birthYear")) || null;
    const year = Number(now.date.slice(0, 4));
    if (!studentName) return { error: "Enter the student's name." };
    if (birthYear !== null && (birthYear < year - 90 || birthYear > year)) return { error: "Check the year of birth." };
  }
  const res = await db().begin(async (tx) => {
    const [lock] = await tx`select capacity from batches where id = ${b.id} for update`;
    const [n] = await tx`select count(*)::int as n from enrolments where batch_id = ${b.id} and status = 'active'`;
    if (n.n >= lock.capacity) return "full";
    const [dupe] = memberId
      ? await tx`select 1 from enrolments where batch_id = ${b.id} and member_id = ${memberId} and status = 'active'`
      : await tx`select 1 from enrolments where batch_id = ${b.id} and visitor_id = ${visitor!.id} and lower(student_name) = lower(${studentName}) and status = 'active'`;
    if (dupe) return "dupe";
    const [e] = await tx`
      insert into enrolments (club_id, batch_id, member_id, visitor_id, student_name, birth_year, created_by)
      values (${club.id}, ${b.id}, ${memberId}, ${visitor?.id ?? null}, ${studentName}, ${birthYear}, ${member?.id ?? visitor!.id})
      returning id`;
    await billEnrolment(tx, club, now.date, e.id);
    return "ok";
  });
  if (res === "full") return { error: "Sorry, this batch is full." };
  if (res === "dupe") return { error: `${studentName} is already in this batch.` };
  const pay = b.fee <= 0 ? "" : member ? " The fee is on your club bill." : " Please pay the fee at the club desk.";
  return done(slug, `${studentName} is enrolled in ${b.name}.${pay}`);
}

export async function withdrawEnrolment(slug: string, enrolmentId: string) {
  const { club } = await requirePermission(slug, "academy");
  await db()`update enrolments set status = 'left' where id = ${enrolmentId} and club_id = ${club.id}`;
  revalidatePath(`/${slug}`, "layout");
}

/** Bill every monthly academy fee that is due now (the same thing the nightly job does). */
export async function billAcademyNow(slug: string): Promise<FormState> {
  const { club } = await requirePermission(slug, "academy");
  const r = await runExtrasJobs(club.id, new Date().toISOString());
  return done(slug, r.academyBilled ? `${r.academyBilled} academy ${r.academyBilled === 1 ? "fee" : "fees"} billed.` : "Nothing new to bill.");
}

async function runnerForBatch(slug: string, batchId: string): Promise<{ u: ClubUser; batch: NonNullable<Awaited<ReturnType<typeof getBatch>>> } | null> {
  const u = await requireClubUser(slug);
  const batch = await getBatch(u.club.id, batchId);
  if (!batch) return null;
  if (u.member && can(u.member, "academy")) return { u, batch };
  if (batch.coach_id && (await canRunCoach(u, batch.coach_id))) return { u, batch };
  return null;
}

/** Coach marks who came to a session. Parents of absent juniors get a WhatsApp (once per session). */
export async function saveAttendance(slug: string, batchId: string, date: string, _: FormState, form: FormData): Promise<FormState> {
  const r = await runnerForBatch(slug, batchId);
  if (!r) return { error: "Not allowed." };
  const { u, batch } = r;
  if (!batchSessions(batch).includes(date)) return { error: "This batch does not meet on that day." };
  if (date > u.now.date) return { error: "You can mark attendance on the day of the session or later." };
  const present = new Set(form.getAll("present").map(String));
  const students = await db()`
    select e.id, e.student_name, e.member_id, e.visitor_id, m.family_of, v.phone as visitor_phone
    from enrolments e left join members m on m.id = e.member_id left join visitors v on v.id = e.visitor_id
    where e.batch_id = ${batch.id} and e.status = 'active'`;
  let absent = 0;
  await db().begin(async (tx) => {
    for (const s of students) {
      const here = present.has(s.id);
      const [a] = await tx`
        insert into attendance (club_id, enrolment_id, session_date, present, marked_by)
        values (${u.club.id}, ${s.id}, ${date}, ${here}, ${u.member?.id ?? u.visitor!.id})
        on conflict (enrolment_id, session_date) do update set present = excluded.present, marked_by = excluded.marked_by, marked_at = now()
        returning id, notified`;
      if (here) continue;
      absent++;
      if (a.notified) continue;
      // The parent: the family head for a member's child, or the non-member parent.
      const parent = s.visitor_id ? { phone: s.visitor_phone as string } : s.family_of ? { memberId: s.family_of as string } : null;
      if (!parent) continue;
      await notify(
        {
          clubId: u.club.id,
          ...parent,
          kind: "academy_absent",
          body: `${u.club.name} Academy: ${s.student_name} was absent from ${batch.name} on ${formatDate(date, "long")}. If this is unexpected, please contact the coach.`,
        },
        tx,
      );
      await tx`update attendance set notified = true where id = ${a.id}`;
    }
  });
  revalidatePath(`/${slug}`, "layout");
  return { ok: `Attendance saved: ${students.length - absent} present${absent ? `, ${absent} absent` : ""}.` };
}

/** Coach's progress note and 1-5 rating for a student, shown to the student or parent in the app. */
export async function saveNote(slug: string, enrolmentId: string, _: FormState, form: FormData): Promise<FormState> {
  const u = await requireClubUser(slug);
  const [e] = await db()`select batch_id from enrolments where id = ${enrolmentId} and club_id = ${u.club.id}`;
  if (!e || !(await runnerForBatch(slug, e.batch_id))) return { error: "Not allowed." };
  const note = str(form, "note");
  const rating = Number(form.get("rating"));
  if (!note) return { error: "Write a short note." };
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return { error: "Pick a rating from 1 to 5." };
  await db()`update enrolments set note = ${note}, rating = ${rating}, noted_at = now() where id = ${enrolmentId}`;
  return done(slug, "Note saved.");
}

// ---------- non-member fees ----------

export async function markFeePaid(slug: string, feeId: string, _: FormState, form: FormData): Promise<FormState> {
  const { club, member } = await requireDesk(slug);
  const method = str(form, "method");
  if (!["cash", "upi", "card", "cheque"].includes(method)) return { error: "Choose how it was paid." };
  const [f] = await db()`update visitor_fees set status = 'paid', method = ${method}, reference = ${str(form, "reference") || null},
    paid_at = now(), recorded_by = ${member.id} where id = ${feeId} and club_id = ${club.id} and status = 'due' returning id`;
  if (!f) return { error: "Already paid or cancelled." };
  return done(slug, "Marked paid.");
}

export async function settleFee(slug: string, feeId: string, to: "void" | "refunded") {
  const { club } = await requireDesk(slug);
  if (to === "void") await db()`update visitor_fees set status = 'void' where id = ${feeId} and club_id = ${club.id} and status = 'due'`;
  else await db()`update visitor_fees set status = 'void', reference = coalesce(reference, '') || ' refunded' where id = ${feeId} and club_id = ${club.id} and status = 'refund'`;
  revalidatePath(`/${slug}`, "layout");
}

export type VisitorOrder = { orderId: string; keyId: string; amount: number; name: string; phone: string; club: string };

/** Online payment of a non-member's fee. Off (pay at the desk) until Razorpay keys are set. */
export async function startVisitorPayment(slug: string, feeId: string): Promise<{ error?: string; order?: VisitorOrder }> {
  const { club, visitor } = await requireClubUser(slug);
  if (!visitor) return { error: "Members pay from My account." };
  if (!razorpayEnabled()) return { error: "Online payment is not set up yet. Please pay at the club desk." };
  const [f] = await db()`select id, total from visitor_fees where id = ${feeId} and visitor_id = ${visitor.id} and status = 'due'`;
  if (!f) return { error: "Nothing to pay." };
  const order = await createOrder(f.total, `${club.slug}-v-${Date.now()}`, { club: club.slug, fee: f.id });
  await db()`update visitor_fees set gateway_order_id = ${order.id} where id = ${f.id}`;
  return { order: { orderId: order.id, keyId: process.env.RAZORPAY_KEY_ID!, amount: f.total, name: visitor.name, phone: visitor.phone, club: club.name } };
}

export async function confirmVisitorPayment(
  slug: string,
  r: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string },
): Promise<FormState> {
  const { club, visitor } = await requireClubUser(slug);
  if (!visitor || !(await verifySignature(r.razorpay_order_id, r.razorpay_payment_id, r.razorpay_signature)))
    return { error: "We could not confirm this payment. If money was taken, please contact the desk." };
  const [f] = await db()`update visitor_fees set status = 'paid', method = 'online', reference = ${r.razorpay_payment_id}, paid_at = now()
    where gateway_order_id = ${r.razorpay_order_id} and club_id = ${club.id} and visitor_id = ${visitor.id} returning id`;
  if (!f) return { error: "Payment not found. Please contact the desk." };
  return done(slug, "Payment received. Thank you!");
}

// ---------- notices ----------

export async function postNotice(slug: string, _: FormState, form: FormData): Promise<FormState> {
  const { club, member } = await requirePermission(slug, "events");
  const title = str(form, "title");
  const body = str(form, "body");
  const expires = str(form, "expiresOn");
  const sendTo = str(form, "sendTo");
  if (!title) return { error: "Add a title." };
  if (expires && !isDate(expires)) return { error: "Check the date the notice ends." };
  const file = form.get("image");
  let image: Buffer | null = null;
  let imageType: string | null = null;
  if (file instanceof File && file.size > 0) {
    if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type)) return { error: "The picture must be a JPG, PNG, WebP or GIF." };
    if (file.size > NOTICE_IMAGE_MAX) return { error: `The picture is ${Math.ceil(file.size / 1024)} KB. Please use one under 100 KB.` };
    image = Buffer.from(await file.arrayBuffer());
    imageType = file.type;
  }
  const to = sendTo === "all" ? "all" : sendTo.startsWith("cat:") ? sendTo.slice(4) : null;
  let sent = 0;
  await db().begin(async (tx) => {
    await tx`insert into notices (club_id, title, body, image, image_type, pinned, expires_on, sent_to, created_by)
      values (${club.id}, ${title}, ${body}, ${image}, ${imageType}, ${form.get("pinned") === "on"}, ${expires || null}, ${to}, ${member.id})`;
    if (!to) return;
    const people = await tx`select id from members where club_id = ${club.id} and active
      ${to === "all" ? tx`` : tx`and category = ${to}`}`;
    await notify(
      people.map((p) => ({ clubId: club.id, memberId: p.id as string, kind: "notice", body: `${club.name}: ${title}${body ? `\n\n${body}` : ""}` })),
      tx,
    );
    sent = people.length;
  });
  return done(slug, `Notice posted.${to ? ` WhatsApp queued for ${sent} ${sent === 1 ? "member" : "members"}.` : ""}`);
}

export async function deleteNotice(slug: string, id: string) {
  const { club } = await requirePermission(slug, "events");
  await db()`delete from notices where id = ${id} and club_id = ${club.id}`;
  revalidatePath(`/${slug}`, "layout");
}

export async function togglePin(slug: string, id: string) {
  const { club } = await requirePermission(slug, "events");
  await db()`update notices set pinned = not pinned where id = ${id} and club_id = ${club.id}`;
  revalidatePath(`/${slug}`, "layout");
}

// ---------- driving range ----------

type RangeReq = { date: string; time: string; bay?: number; buckets: number; memberId?: string; guestName?: string; guestPhone?: string; paid?: boolean };

async function placeRange(slug: string, req: RangeReq, desk: boolean): Promise<FormState> {
  const { club, member, now } = await requireMember(slug);
  const { range } = await clubExtras(club.id);
  if (range.bays <= 0) return { error: "Range booking is not open." };
  if (!rangeSlots(range).includes(req.time)) return { error: "Pick a time slot." };
  const last = addDays(now.date, range.windowDays - 1);
  if (!isDate(req.date) || req.date < now.date || (!desk && req.date > last)) return { error: "Pick a day within the booking window." };
  if (minutesFromNow(now, req.date, req.time) + range.slotMin <= 0) return { error: "This slot is over." };
  if (!desk && minutesFromNow(now, req.date, req.time) <= 0) return { error: "This slot has started. Please ask at the desk." };
  if (!Number.isInteger(req.buckets) || req.buckets < 0 || req.buckets > range.maxBuckets) return { error: `Up to ${range.maxBuckets} buckets.` };
  const amount = rangePrice(range, req.buckets);
  const target = req.memberId
    ? ((await db()`select id, name, family_of from members where id = ${req.memberId} and club_id = ${club.id} and active`)[0] as
        | { id: string; name: string; family_of: string | null }
        | undefined)
    : undefined;
  if (req.memberId && !target) return { error: "Member not found." };
  if (!target && !req.guestName) return { error: "Choose a member or enter the visitor's name." };
  const taken = (await db()`select bay from range_bookings where club_id = ${club.id} and play_date = ${req.date}
    and start_time = ${req.time} and status = 'booked'`).map((r) => r.bay as number);
  const bays = req.bay ? [req.bay] : Array.from({ length: range.bays }, (_, i) => i + 1).filter((b) => !taken.includes(b));
  if (req.bay && (req.bay < 1 || req.bay > range.bays || taken.includes(req.bay))) return { error: `Bay ${req.bay} is taken.` };
  if (!bays.length) return { error: "All bays are taken at this time. Pick another slot." };
  const bay = bays[0];
  const label = `Driving range bay ${bay}, ${formatDate(req.date)} ${formatTime(req.time)}${req.buckets ? `, ${req.buckets} ${req.buckets === 1 ? "bucket" : "buckets"}` : ""}`;
  try {
    await db().begin(async (tx) => {
      const [r] = await tx`
        insert into range_bookings (club_id, play_date, start_time, bay, buckets, member_id, guest_name, guest_phone, amount, paid, made_by)
        values (${club.id}, ${req.date}, ${req.time}, ${bay}, ${req.buckets}, ${target?.id ?? null}, ${target ? null : req.guestName!},
                ${target ? null : req.guestPhone || null}, ${amount}, ${!!req.paid}, ${member.id})
        returning id`;
      if (target && amount > 0) {
        const chargeId = await addCharge(tx, club, now.date, {
          accountId: accountOf(target), memberId: target.id, kind: "range", description: label, amount, dueDate: req.date, createdBy: member.id,
        });
        await tx`update range_bookings set charge_id = ${chargeId} where id = ${r.id}`;
      }
    });
  } catch (e) {
    if ((e as { code?: string }).code === "23505") return { error: "That bay has just been taken. Please try again." };
    throw e;
  }
  return done(slug, `Booked: ${label}.`);
}

export async function bookRange(slug: string, _: FormState, form: FormData): Promise<FormState> {
  const { member } = await requireMember(slug);
  return placeRange(slug, { date: str(form, "date"), time: str(form, "time"), buckets: Number(form.get("buckets") || 0), memberId: member.id }, false);
}

export async function deskRange(slug: string, _: FormState, form: FormData): Promise<FormState> {
  await requirePermission(slug, "teesheet");
  const memberId = str(form, "memberId");
  const phone = str(form, "guestPhone");
  return placeRange(
    slug,
    {
      date: str(form, "date"),
      time: str(form, "time"),
      bay: Number(form.get("bay")) || undefined,
      buckets: Number(form.get("buckets") || 0),
      memberId: memberId || undefined,
      guestName: memberId ? undefined : str(form, "guestName"),
      guestPhone: phone ? await cleanPhone(phone) : undefined,
      paid: form.get("paid") === "on",
    },
    true,
  );
}

export async function cancelRange(slug: string, id: string): Promise<FormState> {
  const { club, member, now } = await requireMember(slug);
  const [r] = await db()`select id, member_id, charge_id, to_char(play_date, 'YYYY-MM-DD') as play_date, to_char(start_time, 'HH24:MI') as start_time
    from range_bookings where id = ${id} and club_id = ${club.id} and status = 'booked'`;
  if (!r) return { error: "Booking not found." };
  const desk = can(member, "teesheet");
  if (!desk && r.member_id !== member.id) return { error: "Not allowed." };
  if (!desk && minutesFromNow(now, r.play_date, r.start_time) <= 0) return { error: "This slot has started. Please ask at the desk." };
  await db().begin(async (tx) => {
    await tx`update range_bookings set status = 'cancelled' where id = ${r.id}`;
    if (r.charge_id) await creditCharge(tx, club, now.date, r.charge_id, "Range booking cancelled", member.id);
  });
  return done(slug, "Range booking cancelled.");
}

export async function setRangePaid(slug: string, id: string, paid: boolean) {
  const { club } = await requirePermission(slug, "teesheet");
  await db()`update range_bookings set paid = ${paid} where id = ${id} and club_id = ${club.id} and member_id is null`;
  revalidatePath(`/${slug}/club/range/desk`);
}

// ---------- clubhouse charges ----------

export async function addSlip(slug: string, _: FormState, form: FormData): Promise<FormState> {
  const { club, member, now } = await requirePermission(slug, "charges");
  const memberId = str(form, "memberId");
  const item = str(form, "item");
  const qty = Number(form.get("quantity") || 1);
  const unit = parseRupees(str(form, "price"));
  const [target] = uuid(memberId)
    ? await db()`select id, name, family_of from members where id = ${memberId} and club_id = ${club.id} and active`
    : [];
  if (!target) return { error: "Choose the member." };
  if (!item) return { error: "Enter the item." };
  if (!Number.isInteger(qty) || qty < 1 || qty > 999) return { error: "Quantity must be a whole number." };
  if (Number.isNaN(unit) || unit <= 0) return { error: "Enter the price in rupees." };
  const amount = unit * qty;
  await db().begin(async (tx) => {
    const chargeId = await addCharge(tx, club, now.date, {
      accountId: accountOf(target as never),
      memberId: target.id,
      kind: "clubhouse",
      description: `Clubhouse: ${item}${qty > 1 ? ` × ${qty}` : ""}`,
      amount,
      createdBy: member.id,
    });
    await tx`insert into charge_slips (club_id, member_id, item, quantity, unit_price, amount, charge_id, slip_date, created_by)
      values (${club.id}, ${target.id}, ${item}, ${qty}, ${unit}, ${amount}, ${chargeId}, ${now.date}, ${member.id})`;
  });
  return done(slug, `Added to ${target.name}'s bill.`);
}

export async function voidSlip(slug: string, slipId: string): Promise<FormState> {
  const { club, member, now } = await requirePermission(slug, "charges");
  const [s] = await db()`select charge_id from charge_slips where id = ${slipId} and club_id = ${club.id}`;
  if (!s?.charge_id) return { error: "Slip not found." };
  const id = await db().begin((tx) => creditCharge(tx, club, now.date, s.charge_id, "Clubhouse slip cancelled", member.id));
  return id ? done(slug, "Slip cancelled.") : { error: "This slip was already cancelled." };
}

export async function saveItem(slug: string, _: FormState, form: FormData): Promise<FormState> {
  const { club } = await requirePermission(slug, "charges");
  const name = str(form, "name");
  const price = parseRupees(str(form, "price"));
  const section = ["Food", "Drinks", "Pro shop"].includes(str(form, "section")) ? str(form, "section") : "Food";
  if (!name || Number.isNaN(price)) return { error: "Enter the item name and price in rupees." };
  await db()`insert into charge_items (club_id, name, section, price) values (${club.id}, ${name}, ${section}, ${price})
    on conflict (club_id, name) do update set price = excluded.price, section = excluded.section, active = true`;
  return done(slug, `${name} saved.`);
}

export async function removeItem(slug: string, id: string) {
  const { club } = await requirePermission(slug, "charges");
  await db()`update charge_items set active = false where id = ${id} and club_id = ${club.id}`;
  revalidatePath(`/${slug}/club/charges`);
}
