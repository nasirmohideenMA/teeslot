"use server";

import { revalidatePath } from "next/cache";
import { PERMISSIONS } from "./permissions";
import { redirect } from "next/navigation";
import { db } from "./db";
import {
  canMemberCancel,
  normalizeRules,
  blockFor,
  checkBooking,
  guestFeeFor,
  type Rules,
} from "./rules";
import { clearSession, setSession } from "./session";
import { sendCode, verifyCode } from "./otp";
import {
  dayBlocks,
  getBooking,
  getClubOr404,
  isStaff,
  memberDayCounts,
  requireMember,
  requirePermission,
  upcomingMadeBy,
} from "./data";
import { billGuests, bookingBlock, creditGuests } from "./ledger";

export type FormState = { error?: string; ok?: string; step?: "code"; phone?: string } | undefined;

/** Keep the last 10 digits, so +91 98450 12345 and 9845012345 match. */
export async function cleanPhone(raw: string) {
  return raw.replace(/\D/g, "").slice(-10);
}

// ---------- sign in ----------

export async function requestCode(slug: string, _: FormState, form: FormData): Promise<FormState> {
  const club = await getClubOr404(slug);
  const phone = await cleanPhone(String(form.get("phone") ?? ""));
  if (phone.length !== 10) return { error: "Enter your 10 digit mobile number." };
  const [m] = await db()`select id from members where club_id = ${club.id} and phone = ${phone} and active
    union all select id from visitors where club_id = ${club.id} and phone = ${phone} and active`;
  if (!m) return { error: "This number is not on the club's member list. Please call the desk." };
  await sendCode(phone);
  return { step: "code", phone };
}

export async function verifySignIn(slug: string, _: FormState, form: FormData): Promise<FormState> {
  const club = await getClubOr404(slug);
  const phone = await cleanPhone(String(form.get("phone") ?? ""));
  const code = String(form.get("code") ?? "").trim();
  const [m] = await db()`select id, role from members where club_id = ${club.id} and phone = ${phone} and active`;
  if (!m) {
    // Not a member: a non-member login (academy parent, lesson client or outside coach) goes to the Club page only.
    const [v] = await db()`select id from visitors where club_id = ${club.id} and phone = ${phone} and active`;
    if (!v || !(await verifyCode(phone, code))) return { step: "code", phone, error: "That code is not right." };
    await setSession({ memberId: "", clubId: club.id, visitorId: v.id });
    redirect(`/${slug}/club`);
  }
  if (!(await verifyCode(phone, code))) return { step: "code", phone, error: "That code is not right." };
  await setSession({ memberId: m.id, clubId: club.id });
  redirect(m.role === "member" ? `/${slug}` : `/${slug}/staff`);
}

export async function signOut(slug: string) {
  await clearSession();
  redirect(`/${slug}/login`);
}

// ---------- bookings ----------

export async function createBooking(slug: string, _: FormState, form: FormData): Promise<FormState> {
  const { club, member, now } = await requireMember(slug);
  const staff = isStaff(member);
  const date = String(form.get("date"));
  const time = String(form.get("time"));
  const tee = String(form.get("tee"));
  const staffMode = staff && form.get("staffMode") === "1";

  // Who the booking is for. Members always play in their own booking; staff pick the lead player.
  const bookerId = staffMode ? String(form.get("bookerId") || "") : member.id;
  if (!bookerId) return { error: "Choose the member this booking is for." };
  const memberIds = [...new Set([bookerId, ...form.getAll("memberId").map(String).filter(Boolean)])];
  const guests = form
    .getAll("guest")
    .map((g) => String(g).trim())
    .filter(Boolean);

  const players = await db()`
    select id, name, category from members where club_id = ${club.id} and active and id in ${db()(memberIds)}`;
  if (players.length !== memberIds.length) return { error: "One of the players is not an active member." };
  const booker = players.find((p) => p.id === bookerId)!;

  const [taken] = await db()`
    select 1 from bookings where club_id = ${club.id} and play_date = ${date}
    and tee_time = ${time} and start_tee = ${tee} and status <> 'cancelled'`;
  const counts = await memberDayCounts(club.id, date, memberIds);
  const errors = checkBooking({
    rules: club.rules,
    now,
    date,
    time,
    tee,
    bookerCategory: booker.category,
    playerCount: memberIds.length + guests.length,
    guestCount: guests.length,
    memberDayCounts: players.map((p) => ({ name: p.id === member.id ? "You" : p.name, count: counts.get(p.id) ?? 0 })),
    bookerUpcoming: await upcomingMadeBy(club.id, bookerId, now.date),
    slotTaken: !!taken,
    block: blockFor(await dayBlocks(club.id, date), time, tee),
    staffOverride: staffMode,
  });
  if (errors.length) return { error: errors.join(" ") };
  if (!staffMode) {
    const blocked = await bookingBlock(club, member, now.date);
    if (blocked) return { error: `${blocked} Please pay from My account to book again.` };
  }

  const fee = guestFeeFor(club.rules, date);
  let bookingId: string;
  try {
    bookingId = await db().begin(async (tx) => {
      const [b] = await tx`
        insert into bookings (club_id, play_date, tee_time, start_tee, booked_by, made_by, notes)
        values (${club.id}, ${date}, ${time}, ${tee}, ${bookerId}, ${member.id}, ${String(form.get("notes") || "") || null})
        returning id`;
      for (const id of memberIds) await tx`insert into booking_players (booking_id, member_id) values (${b.id}, ${id})`;
      for (const g of guests)
        await tx`insert into booking_players (booking_id, guest_name, guest_fee) values (${b.id}, ${g}, ${fee})`;
      await billGuests(tx, club, now.date, b.id);
      return b.id as string;
    });
  } catch (e) {
    if ((e as { code?: string }).code === "23505") return { error: "Sorry, this tee time has just been taken." };
    throw e;
  }
  revalidatePath(`/${slug}`, "layout");
  redirect(staffMode ? `/${slug}/staff?date=${date}` : `/${slug}/bookings/${bookingId}?new=1`);
}

export async function cancelBooking(slug: string, bookingId: string): Promise<FormState> {
  const { club, member, now } = await requireMember(slug);
  const b = await getBooking(club.id, bookingId);
  if (!b || b.status === "cancelled") return { error: "Booking not found." };
  const staff = isStaff(member);
  if (!staff) {
    if (b.booked_by !== member.id) return { error: "Only the member who made the booking can cancel it." };
    if (!canMemberCancel(club.rules, now, b.play_date, b.tee_time))
      return { error: `Bookings can only be cancelled up to ${club.rules.cancelCutoffHours} hours before. Please call the desk.` };
  }
  await db().begin(async (tx) => {
    await tx`update bookings set status = 'cancelled', cancelled_at = now() where id = ${b.id}`;
    const guestIds = b.players.filter((p) => p.is_guest).map((p) => p.id);
    await creditGuests(tx, club, now.date, guestIds, "Booking cancelled", member.id);
  });
  revalidatePath(`/${slug}`, "layout");
  return { ok: "Booking cancelled." };
}

/** Members can change who plays: remove a player or add a guest/member, within the group size. */
export async function updatePlayers(slug: string, bookingId: string, _: FormState, form: FormData): Promise<FormState> {
  const { club, member, now } = await requireMember(slug);
  const b = await getBooking(club.id, bookingId);
  if (!b || b.status === "cancelled") return { error: "Booking not found." };
  if (!isStaff(member) && b.booked_by !== member.id) return { error: "Only the member who made the booking can change it." };
  const remove = form.getAll("remove").map(String);
  const addMembers = form.getAll("memberId").map(String).filter((id) => id && !b.players.some((p) => p.member_id === id));
  const addGuests = form.getAll("guest").map((g) => String(g).trim()).filter(Boolean);
  const remaining = b.players.filter((p) => !remove.includes(p.id));
  if (!remaining.some((p) => p.member_id === b.booked_by))
    return { error: "The member who made the booking has to stay in the group. Cancel the booking instead." };
  const total = remaining.length + addMembers.length + addGuests.length;
  if (total > club.rules.maxPlayers) return { error: `A group can have at most ${club.rules.maxPlayers} players.` };
  const guestTotal = remaining.filter((p) => p.is_guest).length + addGuests.length;
  if (!isStaff(member) && guestTotal > club.rules.maxGuests)
    return { error: `A booking can have at most ${club.rules.maxGuests} guests.` };
  if (addMembers.length && !isStaff(member) && club.rules.maxBookingsPerDay > 0) {
    const counts = await memberDayCounts(club.id, b.play_date, addMembers);
    if ([...counts.values()].some((n) => n >= club.rules.maxBookingsPerDay))
      return { error: "One of those members already has a booking that day." };
  }
  const fee = guestFeeFor(club.rules, b.play_date);
  await db().begin(async (tx) => {
    if (remove.length) {
      await creditGuests(tx, club, now.date, remove, "Guest removed from booking", member.id);
      await tx`delete from booking_players where booking_id = ${b.id} and id in ${tx(remove)}`;
    }
    for (const id of addMembers) await tx`insert into booking_players (booking_id, member_id) values (${b.id}, ${id})`;
    for (const g of addGuests)
      await tx`insert into booking_players (booking_id, guest_name, guest_fee) values (${b.id}, ${g}, ${fee})`;
    await billGuests(tx, club, now.date, b.id);
  });
  revalidatePath(`/${slug}`, "layout");
  return { ok: "Players updated." };
}

// ---------- staff ----------

export async function setCheckedIn(slug: string, bookingId: string, checkedIn: boolean) {
  const { club } = await requirePermission(slug, "teesheet");
  await db()`update bookings set status = ${checkedIn ? "checked_in" : "booked"}
    where id = ${bookingId} and club_id = ${club.id} and status <> 'cancelled'`;
  revalidatePath(`/${slug}/staff`);
}

export async function setFeeSettled(slug: string, playerId: string, settled: boolean) {
  const { club } = await requirePermission(slug, "teesheet");
  await db()`update booking_players p set fee_settled = ${settled} from bookings b
    where p.id = ${playerId} and b.id = p.booking_id and b.club_id = ${club.id}`;
  revalidatePath(`/${slug}/staff`);
}

export async function moveBooking(slug: string, _: FormState, form: FormData): Promise<FormState> {
  const { club } = await requirePermission(slug, "teesheet");
  const id = String(form.get("bookingId"));
  const [time, tee] = String(form.get("to")).split("|");
  const b = await getBooking(club.id, id);
  if (!b) return { error: "Booking not found." };
  if (blockFor(await dayBlocks(club.id, b.play_date), time, tee)) return { error: "That time is blocked." };
  try {
    await db()`update bookings set tee_time = ${time}, start_tee = ${tee} where id = ${id} and club_id = ${club.id}`;
  } catch (e) {
    if ((e as { code?: string }).code === "23505") return { error: "That tee time is already booked." };
    throw e;
  }
  revalidatePath(`/${slug}/staff`);
  redirect(`/${slug}/staff?date=${b.play_date}`);
}

export async function addBlock(slug: string, _: FormState, form: FormData): Promise<FormState> {
  const { club } = await requirePermission(slug, "teesheet");
  const date = String(form.get("date"));
  const start = String(form.get("start"));
  const end = String(form.get("end"));
  const tee = String(form.get("tee") || "") || null;
  const reason = String(form.get("reason") || "").trim();
  if (!reason) return { error: "Add a reason, for example Tournament or Maintenance." };
  if (end <= start) return { error: "The end time must be after the start time." };
  await db()`insert into blocks (club_id, play_date, start_time, end_time, start_tee, reason)
    values (${club.id}, ${date}, ${start}, ${end}, ${tee}, ${reason})`;
  revalidatePath(`/${slug}`, "layout");
  return { ok: "Time blocked." };
}

export async function removeBlock(slug: string, blockId: string) {
  const { club } = await requirePermission(slug, "teesheet");
  await db()`delete from blocks where id = ${blockId} and club_id = ${club.id}`;
  revalidatePath(`/${slug}`, "layout");
}

// ---------- admin ----------

export async function saveClub(slug: string, _: FormState, form: FormData): Promise<FormState> {
  const { club } = await requireMember(slug, ["admin"]);
  const num = (k: string) => Number(form.get(k));
  const str = (k: string) => String(form.get(k) ?? "").trim();
  const rules: Rules = normalizeRules({
    ...club.rules,
    intervalMin: num("intervalMin"),
    windowDays: num("windowDays"),
    releaseTime: str("releaseTime"),
    maxPlayers: num("maxPlayers"),
    maxGuests: num("maxGuests"),
    maxBookingsPerDay: num("maxBookingsPerDay"),
    maxUpcoming: num("maxUpcoming"),
    cancelCutoffHours: num("cancelCutoffHours"),
    startTees: str("startTees").split(",").map((s) => s.trim()).filter(Boolean),
    weekday: { first: str("weekdayFirst"), last: str("weekdayLast") },
    weekend: { first: str("weekendFirst"), last: str("weekendLast") },
    guestFeeWeekday: num("guestFeeWeekday"),
    guestFeeWeekend: num("guestFeeWeekend"),
    categoryWindowDays: Object.fromEntries(
      str("categoryWindowDays")
        .split("\n")
        .map((l) => l.split(":").map((s) => s.trim()))
        .filter(([k, v]) => k && v && !Number.isNaN(Number(v)))
        .map(([k, v]) => [k, Number(v)]),
    ),
  });
  const bad =
    [rules.intervalMin, rules.windowDays, rules.maxPlayers].some((n) => !Number.isInteger(n) || n < 1) ||
    [rules.maxGuests, rules.maxBookingsPerDay, rules.maxUpcoming, rules.cancelCutoffHours].some(
      (n) => !Number.isInteger(n) || n < 0,
    ) ||
    !rules.startTees.length;
  if (bad) return { error: "Please check the numbers: they must be whole numbers (use 0 for no limit)." };
  const color = /^#[0-9a-fA-F]{6}$/.test(str("brandColor")) ? str("brandColor") : club.brand_color;
  await db()`update clubs set name = ${str("name") || club.name}, brand_color = ${color},
    desk_phone = ${str("deskPhone") || null}, rules = ${db().json(rules as never)} where id = ${club.id}`;
  revalidatePath(`/${slug}`, "layout");
  return { ok: "Saved." };
}

/**
 * Paste a member list: one per line, "Name, Mobile, Category[, role]".
 * Existing numbers are updated, new ones added. Nobody is deleted.
 */
export async function importMembers(slug: string, _: FormState, form: FormData): Promise<FormState> {
  const { club } = await requireMember(slug, ["admin"]);
  const lines = String(form.get("list") ?? "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  type Row = { name: string; phone: string; category: string; role: string; familyOf: string; joined: string | null };
  const rows: Row[] = [];
  const problems: string[] = [];
  for (const [i, line] of lines.entries()) {
    const [name, phoneRaw, category, roleRaw, familyRaw, joinedRaw] = line.split(/\t|,/).map((s) => s?.trim() ?? "");
    if (/^name$/i.test(name)) continue; // header row
    const phone = await cleanPhone(phoneRaw ?? "");
    const role = (roleRaw || "member").toLowerCase();
    const familyOf = familyRaw ? await cleanPhone(familyRaw) : "";
    const joined = parseDate(joinedRaw ?? "");
    if (
      !name ||
      phone.length !== 10 ||
      !["member", "staff", "admin"].includes(role) ||
      (familyRaw && (familyOf.length !== 10 || familyOf === phone)) ||
      (joinedRaw && !joined)
    ) {
      problems.push(`line ${i + 1}`);
      continue;
    }
    rows.push({ name, phone, category: category || "Member", role, familyOf, joined });
  }
  if (!rows.length) return { error: "No valid rows found. Use: Name, Mobile, Category" };
  // Family heads first, so family members can be linked to them.
  rows.sort((a, b) => Number(!!a.familyOf) - Number(!!b.familyOf));
  for (const r of rows) {
    let head: string | null = null;
    if (r.familyOf) {
      const [h] = await db()`select id from members where club_id = ${club.id} and phone = ${r.familyOf} and family_of is null`;
      if (!h) {
        problems.push(`${r.name} (family head ${r.familyOf} not found)`);
        continue;
      }
      head = h.id;
    }
    await db()`insert into members (club_id, name, phone, category, role, family_of, joined_on)
      values (${club.id}, ${r.name}, ${r.phone}, ${r.category}, ${r.role}, ${head}, ${r.joined ?? db()`current_date`})
      on conflict (club_id, phone) do update set name = excluded.name, category = excluded.category,
        role = excluded.role, family_of = excluded.family_of, active = true
        ${r.joined ? db()`, joined_on = excluded.joined_on` : db()``}`;
  }
  revalidatePath(`/${slug}/admin`);
  return {
    ok: `${rows.length} members saved.` + (problems.length ? ` Skipped ${problems.join(", ")} (check name and mobile).` : ""),
  };
}

/** "2024-06-01", "01/06/2024" or "1-6-2024" -> "2024-06-01". */
function parseDate(raw: string): string | null {
  const t = raw.trim();
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return null;
}

export async function setMemberActive(slug: string, memberId: string, active: boolean) {
  const { club, member } = await requireMember(slug, ["admin"]);
  if (memberId === member.id) return;
  await db()`update members set active = ${active} where id = ${memberId} and club_id = ${club.id}`;
  revalidatePath(`/${slug}/admin`);
}

/** Secretary ticks what a staff member may do. */
export async function setPermissions(slug: string, memberId: string, form: FormData) {
  const { club } = await requireMember(slug, ["admin"]);
  const perms = Object.keys(PERMISSIONS).filter((p) => form.get(p) === "on");
  await db()`update members set permissions = ${perms} where id = ${memberId} and club_id = ${club.id} and role = 'staff'`;
  revalidatePath(`/${slug}/admin`);
}
