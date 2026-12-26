"use server";

import { revalidatePath } from "next/cache";
import { PERMISSIONS, landingFor, playOnly } from "./permissions";
import { redirect } from "next/navigation";
import { db } from "./db";
import {
  canMemberCancel,
  minutesUntil,
  normalizeRules,
  refundsGuestFee,
  blockFor,
  checkBooking,
  guestFeeFor,
  type Rules,
} from "./rules";
import { clearSession, setSession } from "./session";
import { sendCode, verifyCode } from "./otp";
import {
  dayBlocks,
  dayBookings,
  getBooking,
  getClubOr404,
  isStaff,
  memberDayCounts,
  requireMember,
  requirePermission,
  upcomingMadeBy,
} from "./data";
import { accountOf, billGuests, bookingBlock, creditGuests } from "./ledger";
import { notify } from "./notify";
import { formatTime } from "./time";
import { extraBookingErrors, isJunior, weekdayOf } from "./booking";
import {
  cancelBookingNow,
  chargeBookingExtras,
  creditBookingExtras,
  freeBuggies,
  guestMonthCounts,
  heldForOthers,
  markWaitlistTaken,
  notifyBooked,
  refreshWaitlist,
  reservedAt,
  reservedTimes,
  when,
} from "./booking-data";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ids = (vals: FormDataEntryValue[]) => vals.map(String).filter((id) => UUID.test(id));

export type FormState = { error?: string; ok?: string; step?: "code"; phone?: string; name?: string } | undefined;

/** Keep the last 10 digits, so +91 98450 12345 and 9845012345 match. */
export async function cleanPhone(raw: string) {
  return raw.replace(/\D/g, "").slice(-10);
}

// ---------- sign in ----------

export async function requestCode(slug: string, _: FormState, form: FormData): Promise<FormState> {
  const club = await getClubOr404(slug);
  const phone = await cleanPhone(String(form.get("phone") ?? ""));
  if (phone.length !== 10) return { error: "Enter your 10 digit mobile number." };
  const [m] = await db()`select name, club_role from members where club_id = ${club.id} and phone = ${phone} and active
    union all select name, null from visitors where club_id = ${club.id} and phone = ${phone} and active`;
  if (!m) {
    const [g] = await db()`select 1 from members where club_id = ${club.id} and phone = ${phone} and play_guest`;
    if (g) return { error: "You play here as a guest. Tap Play as guest below." };
    return { error: "This number is not on the club's member list. Please call the desk, or tap Play as guest below." };
  }
  await sendCode(phone);
  // Greet them by name (and club title), so they know the number is the right one.
  // First name only, never the club title: anyone can type a number here, so say as little as possible.
  return { step: "code", phone, name: String(m.name).split(/\s+/)[0] };
}

export async function verifySignIn(slug: string, _: FormState, form: FormData): Promise<FormState> {
  const club = await getClubOr404(slug);
  const phone = await cleanPhone(String(form.get("phone") ?? ""));
  const code = String(form.get("code") ?? "").trim();
  const [m] = await db()`select *, exists (select 1 from coaches c where c.member_id = members.id and c.active) as coach
    from members where club_id = ${club.id} and phone = ${phone} and active`;
  if (!m) {
    // Not a member: a non-member login (academy parent, lesson client or outside coach) goes to the Club page only.
    const [v] = await db()`select id from visitors where club_id = ${club.id} and phone = ${phone} and active`;
    if (!v || !(await verifyCode(phone, code))) return { step: "code", phone, error: "That code is not right." };
    await setSession({ memberId: "", clubId: club.id, visitorId: v.id });
    redirect(`/${slug}/club`);
  }
  if (!(await verifyCode(phone, code))) return { step: "code", phone, error: "That code is not right." };
  await setSession({ memberId: m.id, clubId: club.id });
  // One count per sign-in for the owner's usage report; never stops the sign-in.
  await db()`insert into usage_daily (member_id, club_id, day, area, requests)
    values (${m.id}, ${club.id}, (now() at time zone 'Asia/Kolkata')::date, 'signin', 1)
    on conflict (member_id, day, area) do update set requests = usage_daily.requests + 1, last_at = now()`.catch(() => {});
  // Straight to the screen their role needs: members book (or play, at a Play-only club), the secretary manages,
  // staff go to their area.
  if (playOnly(club, m as { role: string; full_app?: boolean })) redirect(`/${slug}/play`);
  redirect(`/${slug}${landingFor({ role: m.role, permissions: m.permissions }, { coach: m.coach })}`);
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
  const slot = { date, time, tee };
  const staffMode = staff && form.get("staffMode") === "1";
  const holes = String(form.get("holes")) === "9" ? 9 : 18;
  const buggies = Math.max(0, Math.floor(Number(form.get("buggies") || 0)) || 0);
  const caddies = Math.max(0, Math.floor(Number(form.get("caddies") || 0)) || 0);

  // Who the booking is for. Members always play in their own booking; staff pick the lead player.
  const bookerId = staffMode ? String(form.get("bookerId") || "") : member.id;
  if (!UUID.test(bookerId)) return { error: "Choose the member this booking is for." };
  const memberIds = [...new Set([bookerId, ...ids(form.getAll("memberId"))])];
  const guestPhones = form.getAll("guestPhone").map((g) => String(g).replace(/\D/g, "").slice(-10));
  const guests = form
    .getAll("guest")
    .map((g, i) => ({ name: String(g).trim(), phone: guestPhones[i] || null }))
    .filter((g) => g.name);
  if (guests.some((g) => g.phone && g.phone.length !== 10)) return { error: "A guest's mobile number needs 10 digits, or leave it blank." };

  const players = await db()`
    select id, name, category, family_of from members where club_id = ${club.id} and active and id in ${db()(memberIds)}`;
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
  if (caddies > memberIds.length + guests.length) errors.push("At most one caddie per player.");
  if (buggies > 0) {
    const free = await freeBuggies(club, date, time, holes);
    errors.push(...extraBookingErrors({ rules: club.rules, date, time, guests: [], buggies, buggiesFree: free }));
  }
  if (!staffMode) {
    const reserved = reservedAt(await reservedTimes(club.id, weekdayOf(date)), date, time, tee);
    const monthCounts = await guestMonthCounts(club.id, date, guests);
    const junior = isJunior(club.rules, booker.category);
    const family = accountOf(booker as { id: string; family_of: string | null });
    errors.push(
      ...extraBookingErrors({
        rules: club.rules,
        date,
        time,
        guests: guests.map((g, i) => ({ name: g.name, monthCount: monthCounts[i] })),
        reserved: reserved ? { name: reserved.group_name, inGroup: reserved.member_ids.includes(bookerId) } : null,
        junior: {
          isJunior: junior,
          adultFamilyPlaying: players.some(
            (p) => p.id !== bookerId && !isJunior(club.rules, p.category) && accountOf(p as { id: string; family_of: string | null }) === family,
          ),
        },
      }),
    );
    const held = await heldForOthers(db(), club.id, slot, bookerId);
    if (held && memberIds.length + guests.length > club.rules.maxPlayers - held)
      errors.push("This tee time is being held for a member on the waitlist. Please try again a little later.");
  }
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
        insert into bookings (club_id, play_date, tee_time, start_tee, booked_by, made_by, notes, holes, buggies, caddies)
        values (${club.id}, ${date}, ${time}, ${tee}, ${bookerId}, ${member.id}, ${String(form.get("notes") || "") || null},
                ${holes}, ${buggies}, ${caddies})
        returning id`;
      for (const id of memberIds) await tx`insert into booking_players (booking_id, member_id) values (${b.id}, ${id})`;
      for (const g of guests)
        await tx`insert into booking_players (booking_id, guest_name, guest_fee, guest_phone) values (${b.id}, ${g.name}, ${fee}, ${g.phone})`;
      await billGuests(tx, club, now.date, b.id);
      await chargeBookingExtras(tx, club, now.date, b.id);
      await markWaitlistTaken(tx, club.id, slot, memberIds);
      await notifyBooked(
        tx,
        club,
        { id: b.id, play_date: date, tee_time: time, start_tee: tee, holes },
        bookerId,
        booker.name,
        memberIds,
        staffMode ? club.name + " desk" : undefined,
      );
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
  await cancelBookingNow(club, b, now.date, { by: member.id });
  revalidatePath(`/${slug}`, "layout");
  return { ok: "Booking cancelled." };
}

/** Members can change who plays: remove a player or add a guest/member, within the group size. */
export async function updatePlayers(slug: string, bookingId: string, _: FormState, form: FormData): Promise<FormState> {
  const { club, member, now } = await requireMember(slug);
  const b = await getBooking(club.id, bookingId);
  if (!b || b.status === "cancelled") return { error: "Booking not found." };
  const staff = isStaff(member);
  if (!staff && b.booked_by !== member.id) return { error: "Only the member who made the booking can change it." };
  if (!staff && minutesUntil(now, b.play_date, b.tee_time) <= 0) return { error: "This tee time has already passed." };
  const remove = form.getAll("remove").map(String).filter((id) => b.players.some((p) => p.id === id));
  const addMembers = [...new Set(ids(form.getAll("memberId")))].filter((id) => !b.players.some((p) => p.member_id === id));
  if (addMembers.length) {
    // Only active members of this club can be added.
    const valid = await db()`select id from members where club_id = ${club.id} and active and id in ${db()(addMembers)}`;
    if (valid.length !== addMembers.length) return { error: "One of the players is not an active member." };
  }
  const guestPhones = form.getAll("guestPhone").map((g) => String(g).replace(/\D/g, "").slice(-10));
  const addGuests = form
    .getAll("guest")
    .map((g, i) => ({ name: String(g).trim(), phone: guestPhones[i] || null }))
    .filter((g) => g.name);
  if (addGuests.some((g) => g.phone && g.phone.length !== 10)) return { error: "A guest's mobile number needs 10 digits, or leave it blank." };
  const remaining = b.players.filter((p) => !remove.includes(p.id));
  if (!remaining.some((p) => p.member_id === b.booked_by))
    return { error: "The member who made the booking has to stay in the group. Cancel the booking instead." };
  const total = remaining.length + addMembers.length + addGuests.length;
  if (total > club.rules.maxPlayers) return { error: `A group can have at most ${club.rules.maxPlayers} players.` };
  const guestTotal = remaining.filter((p) => p.is_guest).length + addGuests.length;
  if (!staff && guestTotal > club.rules.maxGuests)
    return { error: `A booking can have at most ${club.rules.maxGuests} guests.` };
  if (addMembers.length && !staff && club.rules.maxBookingsPerDay > 0) {
    const counts = await memberDayCounts(club.id, b.play_date, addMembers);
    if ([...counts.values()].some((n) => n >= club.rules.maxBookingsPerDay))
      return { error: "One of those members already has a booking that day." };
  }
  const slot = { date: b.play_date, time: b.tee_time, tee: b.start_tee };
  if (!staff) {
    const monthCounts = await guestMonthCounts(club.id, b.play_date, addGuests);
    const errors = extraBookingErrors({
      rules: club.rules,
      date: b.play_date,
      time: b.tee_time,
      guests: addGuests.map((g, i) => ({ name: g.name, monthCount: monthCounts[i] })),
    });
    const held = await heldForOthers(db(), club.id, slot, member.id);
    const added = addMembers.length + addGuests.length - remove.length;
    if (held && added > 0 && total > club.rules.maxPlayers - held)
      errors.push("A free spot in this tee time is being held for a member on the waitlist.");
    if (errors.length) return { error: errors.join(" ") };
  }
  const fee = guestFeeFor(club.rules, b.play_date);
  const removedMembers = b.players.filter((p) => remove.includes(p.id) && p.member_id).map((p) => p.member_id!);
  const [me] = await db()`select name from members where id = ${member.id}`;
  await db().begin(async (tx) => {
    if (remove.length) {
      // Inside the cancel limit the club may keep the guest fee on the bill.
      if (refundsGuestFee(club.rules, now, b.play_date, b.tee_time, staff))
        await creditGuests(tx, club, now.date, remove, "Guest removed from booking", member.id);
      await creditBookingExtras(tx, club, now.date, { playerIds: remove }, "Player removed from booking", member.id);
      await tx`delete from booking_players where booking_id = ${b.id} and id in ${tx(remove)}`;
    }
    for (const id of addMembers) await tx`insert into booking_players (booking_id, member_id) values (${b.id}, ${id})`;
    for (const g of addGuests)
      await tx`insert into booking_players (booking_id, guest_name, guest_fee, guest_phone) values (${b.id}, ${g.name}, ${fee}, ${g.phone})`;
    await billGuests(tx, club, now.date, b.id);
    await chargeBookingExtras(tx, club, now.date, b.id);
    await markWaitlistTaken(tx, club.id, slot, addMembers);
    if (addMembers.length) await notifyBooked(tx, club, b, b.booked_by, me.name, addMembers);
    await notify(
      removedMembers.map((id) => ({
        clubId: club.id,
        memberId: id,
        kind: "booking_removed",
        body: `${club.name}: ${me.name} took you off the tee time on ${when(b.play_date, b.tee_time)}.`,
      })),
      tx,
    );
    if (remove.length) await refreshWaitlist(tx, club, slot);
  });
  revalidatePath(`/${slug}`, "layout");
  return { ok: "Players updated." };
}

// ---------- staff ----------

export async function setCheckedIn(slug: string, bookingId: string, checkedIn: boolean) {
  const { club } = await requirePermission(slug, "teesheet");
  await db()`update bookings set status = ${checkedIn ? "checked_in" : "booked"}
    where id = ${bookingId} and club_id = ${club.id} and status <> 'cancelled'`;
  await db()`update booking_players p set arrived_at = ${checkedIn ? db()`coalesce(p.arrived_at, now())` : null},
      no_show_at = ${checkedIn ? null : db()`p.no_show_at`}
    from bookings b where p.booking_id = b.id and b.id = ${bookingId} and b.club_id = ${club.id}`;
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
  if (!/^\d{2}:\d{2}$/.test(time ?? "") || !club.rules.startTees.includes(tee)) return { error: "Choose a tee time to move to." };
  if (blockFor(await dayBlocks(club.id, b.play_date), time, tee)) return { error: "That time is blocked." };
  try {
    await db().begin(async (tx) => {
      await tx`update bookings set tee_time = ${time}, start_tee = ${tee} where id = ${id} and club_id = ${club.id}`;
      // Tell the members in the group, and offer the freed time to anyone waiting for it.
      const moved = b.players.filter((p) => p.member_id).map((p) => p.member_id!);
      await notify(
        moved.map((m) => ({
          clubId: club.id,
          memberId: m,
          kind: "booking_moved",
          body: `${club.name}: the desk moved your tee time on ${when(b.play_date, b.tee_time)} to ${formatTime(time)}${club.rules.startTees.length > 1 ? `, hole ${tee}` : ""}.`,
        })),
        tx,
      );
      await refreshWaitlist(tx, club, { date: b.play_date, time: b.tee_time, tee: b.start_tee });
    });
  } catch (e) {
    if ((e as { code?: string }).code === "23505") return { error: "That tee time is already booked." };
    throw e;
  }
  revalidatePath(`/${slug}/staff`);
  redirect(`/${slug}/staff?date=${b.play_date}`);
}

export async function addBlock(slug: string, _: FormState, form: FormData): Promise<FormState> {
  const { club, member, now } = await requirePermission(slug, "teesheet");
  const date = String(form.get("date"));
  const start = String(form.get("start"));
  const end = String(form.get("end"));
  const tee = String(form.get("tee") || "") || null;
  const reason = String(form.get("reason") || "").trim();
  if (!reason) return { error: "Add a reason, for example Tournament or Maintenance." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end))
    return { error: "Choose the day and the start and end times." };
  if (tee && !club.rules.startTees.includes(tee)) return { error: "Choose a starting hole." };
  if (end <= start) return { error: "The end time must be after the start time." };
  const closure = form.get("closure") === "on";
  await db()`insert into blocks (club_id, play_date, start_time, end_time, start_tee, reason, closure)
    values (${club.id}, ${date}, ${start}, ${end}, ${tee}, ${reason}, ${closure})`;
  let cancelled = 0;
  if (closure) {
    // Closing the course cancels every booking in those hours and tells the players why.
    const block = { start_time: start, end_time: end, start_tee: tee, reason };
    for (const b of await dayBookings(club.id, date)) {
      if (!blockFor([block], b.tee_time, b.start_tee)) continue;
      await cancelBookingNow(club, b, now.date, { by: member.id, reason, closure: true });
      cancelled++;
    }
    await db()`update waitlist set status = 'expired' where club_id = ${club.id} and play_date = ${date}
      and tee_time >= ${start} and tee_time < ${end} and (${tee}::text is null or start_tee = ${tee})
      and status in ('waiting', 'offered')`;
  }
  revalidatePath(`/${slug}`, "layout");
  return {
    ok: closure
      ? `Course closed. ${cancelled} ${cancelled === 1 ? "booking was" : "bookings were"} cancelled and the players told by WhatsApp.`
      : "Time blocked.",
  };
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
    confirmDays: form.has("confirmDays") ? num("confirmDays") : club.rules.confirmDays,
    handicapSource: "club",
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
    [rules.maxGuests, rules.maxBookingsPerDay, rules.maxUpcoming, rules.cancelCutoffHours, rules.confirmDays].some(
      (n) => !Number.isInteger(n) || n < 0,
    ) ||
    !rules.startTees.length;
  if (bad) return { error: "Please check the numbers: they must be whole numbers (use 0 for no limit)." };
  const hhmm = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
  if (![rules.releaseTime, rules.weekday.first, rules.weekday.last, rules.weekend.first, rules.weekend.last].every(hhmm))
    return { error: "Please check the times: use the 24 hour clock, for example 05:30 or 18:30." };
  if (rules.weekday.first >= rules.weekday.last || rules.weekend.first >= rules.weekend.last)
    return { error: "The last tee time must be later than the first." };
  if (rules.intervalMin > 60 || rules.maxPlayers > 8 || new Set(rules.startTees).size !== rules.startTees.length)
    return { error: "Please check the tee time gap (at most 60 minutes), group size (at most 8) and starting holes (each once)." };
  if (![rules.guestFeeWeekday, rules.guestFeeWeekend].every((n) => Number.isFinite(n) && n >= 0))
    return { error: "Guest fees must be 0 or more." };
  const color = /^#[0-9a-fA-F]{6}$/.test(str("brandColor")) ? str("brandColor") : club.brand_color;
  await db()`update clubs set name = ${str("name") || club.name}, brand_color = ${color},
    desk_phone = ${str("deskPhone") || null}, rules = ${db().json(rules as never)} where id = ${club.id}`;
  revalidatePath(`/${slug}`, "layout");
  return { ok: "Saved." };
}

/** Privacy consent at first sign-in: off while testing, the secretary turns it on when the app is rolled out. */
/** The secretary chooses what ordinary members see: the whole app, or only Play. The committee and staff always see it all. */
export async function setPlayOnly(slug: string, form: FormData) {
  const { club } = await requireMember(slug, ["admin"]);
  await db()`update clubs set play_only = ${form.get("playOnly") === "on"} where id = ${club.id}`;
  revalidatePath(`/${slug}`, "layout");
}

export async function setConsentRequired(slug: string, form: FormData) {
  const { club } = await requireMember(slug, ["admin"]);
  await db()`update clubs set consent_required = ${form.get("consent") === "on"} where id = ${club.id}`;
  revalidatePath(`/${slug}`, "layout");
}

/**
 * Paste a member list: one per line, "Name, Mobile, Category[, role]".
 * Existing numbers are updated, new ones added. Nobody is deleted.
 */
export async function importMembers(slug: string, _: FormState, form: FormData): Promise<FormState> {
  const { club, member } = await requireMember(slug, ["admin"]);
  const lines = String(form.get("list") ?? "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  // Blank optional columns keep what the person already has, so pasting a plain "Name, Mobile, Category"
  // list never turns staff or the secretary back into ordinary members, or unlinks families.
  type Row = { name: string; phone: string; category: string | null; role: string | null; familyOf: string; joined: string | null };
  const rows: Row[] = [];
  const problems: string[] = [];
  for (const [i, line] of lines.entries()) {
    const [name, phoneRaw, category, roleRaw, familyRaw, joinedRaw] = line.split(/\t|,/).map((s) => s?.trim() ?? "");
    if (/^name$/i.test(name)) continue; // header row
    const phone = await cleanPhone(phoneRaw ?? "");
    const role = roleRaw ? roleRaw.toLowerCase() : null;
    const familyOf = familyRaw ? await cleanPhone(familyRaw) : "";
    const joined = parseDate(joinedRaw ?? "");
    if (
      !name ||
      phone.length !== 10 ||
      (role && !["member", "staff", "admin"].includes(role)) ||
      (familyRaw && (familyOf.length !== 10 || familyOf === phone)) ||
      (joinedRaw && !joined)
    ) {
      problems.push(`line ${i + 1}`);
      continue;
    }
    rows.push({ name, phone, category: category || null, role, familyOf, joined });
  }
  if (!rows.length) return { error: "No valid rows found. Use: Name, Mobile, Category" };
  // The secretary can't take away their own access here, and the club always keeps a secretary.
  const [me] = await db()`select phone from members where id = ${member.id}`;
  const mine = rows.find((r) => r.phone === me.phone);
  if (mine && mine.role && mine.role !== "admin") mine.role = null;
  const [{ admins }] = await db()`select count(*)::int as admins from members where club_id = ${club.id} and role = 'admin' and active
    and phone not in ${db()(rows.filter((r) => r.role && r.role !== "admin").map((r) => r.phone).concat(["-"]))}`;
  if (admins < 1) return { error: "This list would leave the club without a secretary. Nothing was saved." };
  // Family heads first, so family members can be linked to them.
  rows.sort((a, b) => Number(!!a.familyOf) - Number(!!b.familyOf));
  let saved = 0;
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
    const role = r.role ?? "member";
    // New staff start with the tee sheet only; the secretary ticks more under Title and access.
    const perms = role === "staff" ? ["teesheet"] : [];
    await db()`insert into members (club_id, name, phone, category, role, permissions, family_of, joined_on)
      values (${club.id}, ${r.name}, ${r.phone}, ${r.category ?? "Member"}, ${role}, ${perms}, ${head}, ${r.joined ?? db()`current_date`})
      on conflict (club_id, phone) do update set name = excluded.name, active = true
        ${r.category ? db()`, category = excluded.category` : db()``}
        ${r.role ? db()`, role = excluded.role, permissions = case when members.role = excluded.role then members.permissions else excluded.permissions end` : db()``}
        ${r.familyOf ? db()`, family_of = excluded.family_of` : db()``}
        ${r.joined ? db()`, joined_on = excluded.joined_on` : db()``}`;
    saved++;
  }
  revalidatePath(`/${slug}/admin`);
  return {
    ok: `${saved} members saved.` + (problems.length ? ` Skipped ${problems.join(", ")} (check name and mobile).` : ""),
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

/** Secretary sets a person's club title (Captain, Treasurer…), the Lady tick (ladies' ratings) and, for staff, ticks what they may do. */
export async function setPermissions(slug: string, memberId: string, form: FormData) {
  const { club } = await requireMember(slug, ["admin"]);
  const title = String(form.get("clubRole") ?? "").trim().slice(0, 40) || null;
  await db()`update members set club_role = ${title}, lady = ${form.get("lady") === "on"} where id = ${memberId} and club_id = ${club.id}`;
  // An ordinary member given the whole app at a club whose members see only Play.
  if (form.get("whole") === "1")
    await db()`update members set full_app = ${form.get("fullApp") === "on"} where id = ${memberId} and club_id = ${club.id} and role = 'member'`;
  if (form.get("access") === "1") {
    const perms = Object.keys(PERMISSIONS).filter((p) => form.get(p) === "on");
    // Nothing ticked would mean "every area" (the default for new staff), so keep at least view-only reports.
    await db()`update members set permissions = ${perms.length ? perms : ["reports"]}
      where id = ${memberId} and club_id = ${club.id} and role = 'staff'`;
  }
  revalidatePath(`/${slug}`, "layout");
}
