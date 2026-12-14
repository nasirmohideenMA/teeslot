"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "./db";
import { dayBlocks, getBooking, memberDayCounts, requireMember, requirePermission } from "./data";
import type { FormState } from "./actions";
import { accountOf, bookingBlock } from "./ledger";
import { notify } from "./notify";
import { addDays, blockFor, bookableDates, fromMinutes, minutesUntil, normalizeRules, slotTimes, toMinutes, type Rules } from "./rules";
import {
  checkinState,
  extraBookingErrors,
  isJunior,
  parseCategoryFees,
  parseWindows,
  placeholderPhone,
  spotsForMe,
  weekdayOf,
  DAY_NAMES_LONG,
} from "./booking";
import {
  baseUrl,
  chargeBookingExtras,
  checkinCode,
  creditBookingExtras,
  heldForOthers,
  markWaitlistTaken,
  refreshWaitlist,
  reservedAt,
  reservedTimes,
  todaysBookingFor,
  when,
} from "./booking-data";
import { runStandingBookings } from "./jobs/booking";

const done = (slug: string) => revalidatePath(`/${slug}`, "layout");

// ---------- joining an open spot, dropping out ----------

/** Any member can take an open spot in a part-full tee time. */
export async function joinBooking(slug: string, bookingId: string): Promise<FormState> {
  const { club, member, now } = await requireMember(slug);
  const b = await getBooking(club.id, bookingId);
  if (!b || b.status === "cancelled") return { error: "This tee time is no longer booked. You can book it from the booking screen." };
  if (b.players.some((p) => p.member_id === member.id)) return { error: "You are already in this group." };
  const slot = { date: b.play_date, time: b.tee_time, tee: b.start_tee };
  const errors: string[] = [];
  if (minutesUntil(now, b.play_date, b.tee_time) <= 0) errors.push("This tee time has already passed.");
  else if (!bookableDates(club.rules, now, member.category).includes(b.play_date)) errors.push("This date is not open for booking yet.");
  const block = blockFor(await dayBlocks(club.id, b.play_date), b.tee_time, b.start_tee);
  if (block) errors.push(`This time is blocked: ${block.reason}.`);
  if (club.rules.maxBookingsPerDay > 0) {
    const n = (await memberDayCounts(club.id, b.play_date, [member.id])).get(member.id) ?? 0;
    if (n >= club.rules.maxBookingsPerDay) errors.push("You already have a booking that day.");
  }
  const held = await heldForOthers(db(), club.id, slot, member.id);
  if (spotsForMe(club.rules.maxPlayers, b.players.length, held) < 1)
    errors.push(held ? "The free spot is being held for a member on the waitlist." : "Sorry, this group is now full.");
  const reserved = reservedAt(await reservedTimes(club.id, weekdayOf(b.play_date)), b.play_date, b.tee_time, b.start_tee);
  const family = accountOf(member);
  errors.push(
    ...extraBookingErrors({
      rules: club.rules,
      date: b.play_date,
      time: b.tee_time,
      guests: [],
      reserved: reserved ? { name: reserved.group_name, inGroup: reserved.member_ids.includes(member.id) } : null,
      junior: {
        isJunior: isJunior(club.rules, member.category),
        adultFamilyPlaying: b.players.some(
          (p) => p.member_id && p.category && !isJunior(club.rules, p.category) && (p.family_of ?? p.member_id) === family,
        ),
      },
    }),
  );
  if (errors.length) return { error: errors.join(" ") };
  const blocked = await bookingBlock(club, member, now.date);
  if (blocked) return { error: `${blocked} Please pay from My account to book again.` };

  const base = await baseUrl();
  const result = await db().begin(async (tx) => {
    // Lock the booking so two members cannot take the last spot at once.
    const [live] = await tx`select id from bookings where id = ${b.id} and status <> 'cancelled' for update`;
    if (!live) return "This tee time is no longer booked.";
    const [{ n }] = await tx`select count(*)::int as n from booking_players where booking_id = ${b.id}`;
    if (spotsForMe(club.rules.maxPlayers, n, await heldForOthers(tx, club.id, slot, member.id)) < 1) return "Sorry, this group is now full.";
    await tx`insert into booking_players (booking_id, member_id) values (${b.id}, ${member.id})`;
    await chargeBookingExtras(tx, club, now.date, b.id);
    await markWaitlistTaken(tx, club.id, slot, [member.id]);
    await notify(
      [
        {
          clubId: club.id,
          memberId: b.booked_by,
          kind: "booking_joined",
          body: `${club.name}: ${member.name} joined your tee time on ${when(b.play_date, b.tee_time)} (hole ${b.start_tee} start).`,
        },
        {
          clubId: club.id,
          memberId: member.id,
          kind: "booking_confirmed",
          body: `${club.name}: you joined ${b.booked_by_name}'s group on ${when(b.play_date, b.tee_time)}, hole ${b.start_tee} start, ${b.holes} holes. Details: ${base}/${slug}/bookings/${b.id}`,
        },
      ],
      tx,
    );
    return null;
  });
  if (result) return { error: result };
  done(slug);
  return { ok: "You're in! The member who booked has been told." };
}

/** A member someone else added can take themself off the booking. */
export async function dropOut(slug: string, bookingId: string): Promise<FormState> {
  const { club, member, now } = await requireMember(slug);
  const b = await getBooking(club.id, bookingId);
  const me = b?.players.find((p) => p.member_id === member.id);
  if (!b || b.status === "cancelled" || !me) return { error: "Booking not found." };
  if (b.booked_by === member.id) return { error: "You made this booking. Cancel it instead." };
  if (minutesUntil(now, b.play_date, b.tee_time) <= 0) return { error: "This tee time has already passed." };
  await db().begin(async (tx) => {
    await creditBookingExtras(tx, club, now.date, { playerIds: [me.id] }, "Dropped out of booking", member.id);
    await tx`delete from booking_players where id = ${me.id}`;
    await notify(
      {
        clubId: club.id,
        memberId: b.booked_by,
        kind: "booking_dropout",
        body: `${club.name}: ${member.name} dropped out of your tee time on ${when(b.play_date, b.tee_time)}. The spot is open again.`,
      },
      tx,
    );
    await refreshWaitlist(tx, club, { date: b.play_date, time: b.tee_time, tee: b.start_tee });
  });
  done(slug);
  redirect(`/${slug}/bookings?dropped=1`);
}

// ---------- waitlist ----------

export async function joinWaitlist(slug: string, date: string, time: string, tee: string): Promise<FormState> {
  const { club, member, now } = await requireMember(slug);
  if (!bookableDates(club.rules, now, member.category).includes(date) || minutesUntil(now, date, time) <= 0)
    return { error: "This tee time is not open for booking." };
  if (!club.rules.startTees.includes(tee) || !slotTimes(club.rules, date).includes(time)) return { error: "That is not a tee time." };
  const [b] = await db()`
    select b.id, count(p.id)::int as n, bool_or(p.member_id = ${member.id}) as mine
    from bookings b left join booking_players p on p.booking_id = b.id
    where b.club_id = ${club.id} and b.play_date = ${date} and b.tee_time = ${time} and b.start_tee = ${tee} and b.status <> 'cancelled'
    group by b.id`;
  if (b?.mine) return { error: "You are already playing in this tee time." };
  const held = await heldForOthers(db(), club.id, { date, time, tee }, member.id);
  if (spotsForMe(club.rules.maxPlayers, b?.n ?? 0, held) > 0) return { error: "There is a free spot. You can book it now." };
  await db()`insert into waitlist (club_id, play_date, tee_time, start_tee, member_id) values (${club.id}, ${date}, ${time}, ${tee}, ${member.id})
    on conflict do nothing`;
  done(slug);
  return { ok: "You're on the waitlist. If a spot frees up we'll send you a WhatsApp." };
}

export async function leaveWaitlist(slug: string, waitlistId: string): Promise<FormState> {
  const { club, member } = await requireMember(slug);
  const [w] = await db()`
    update waitlist set status = 'left' where id = ${waitlistId} and club_id = ${club.id} and member_id = ${member.id}
      and status in ('waiting', 'offered')
    returning to_char(play_date, 'YYYY-MM-DD') as date, to_char(tee_time, 'HH24:MI') as time, start_tee as tee`;
  if (w) await db().begin((tx) => refreshWaitlist(tx, club, { date: w.date, time: w.time, tee: w.tee }));
  done(slug);
  return { ok: "You've left the waitlist." };
}

// ---------- arrivals and no-shows (desk) ----------

async function staffPlayer(slug: string, playerId: string) {
  const r = await requirePermission(slug, "teesheet");
  const [p] = await db()`
    select p.id, p.member_id, p.booking_id, to_char(b.play_date, 'YYYY-MM-DD') as play_date, to_char(b.tee_time, 'HH24:MI') as tee_time
    from booking_players p join bookings b on b.id = p.booking_id
    where p.id = ${playerId} and b.club_id = ${r.club.id} and b.status <> 'cancelled'`;
  return { ...r, p };
}

async function syncBookingStatus(bookingId: string) {
  // The group shows as checked in once every member in it has arrived.
  await db()`update bookings b set status = case when not exists (
      select 1 from booking_players p where p.booking_id = b.id and p.member_id is not null and p.arrived_at is null
    ) then 'checked_in' else 'booked' end
    where b.id = ${bookingId} and b.status <> 'cancelled'`;
}

export async function setPlayerArrived(slug: string, playerId: string, arrived: boolean) {
  const { p } = await staffPlayer(slug, playerId);
  if (!p) return;
  await db()`update booking_players set arrived_at = ${arrived ? new Date() : null}, no_show_at = ${arrived ? null : db()`no_show_at`}
    where id = ${playerId}`;
  await syncBookingStatus(p.booking_id);
  revalidatePath(`/${slug}/staff`);
}

export async function setNoShow(slug: string, playerId: string, noShow: boolean) {
  const { club, member, p } = await staffPlayer(slug, playerId);
  if (!p) return;
  await db().begin(async (tx) => {
    const [changed] = await tx`update booking_players set no_show_at = ${noShow ? new Date() : null}, no_show_by = ${noShow ? member.id : null},
        arrived_at = ${noShow ? null : tx`arrived_at`}
      where id = ${playerId} and (no_show_at is null) = ${noShow} returning id`;
    if (changed && noShow && p.member_id)
      await notify(
        {
          clubId: club.id,
          memberId: p.member_id,
          kind: "no_show",
          body: `${club.name}: you were booked for ${when(p.play_date, p.tee_time)} but did not turn up. Please cancel in the app if you can't make it, so another member can play.`,
        },
        tx,
      );
  });
  await syncBookingStatus(p.booking_id);
  revalidatePath(`/${slug}/staff`);
}

/** A member scans the club's QR code at the clubhouse. */
export async function selfCheckIn(slug: string, code: string): Promise<FormState> {
  const { club, member, now } = await requireMember(slug);
  if (code !== (await checkinCode(club.checkin_key, now.date)))
    return { error: "This check-in code is not for today. Please scan the QR code at the clubhouse again." };
  const list = await todaysBookingFor(club.id, member.id, now.date);
  const b = list.find((x) => checkinState(club.rules, now, now.date, x.tee_time) === "open");
  if (!b) {
    const next = list.find((x) => checkinState(club.rules, now, now.date, x.tee_time) === "early");
    return {
      error: next
        ? `Check-in opens ${club.rules.checkinBeforeMin} minutes before your tee time (${fromMinutes(toMinutes(next.tee_time) - club.rules.checkinBeforeMin)}).`
        : "You have no tee time to check in for right now. Please see the desk.",
    };
  }
  if (!b.arrived) {
    await db()`update booking_players set arrived_at = now(), no_show_at = null where id = ${b.player_id}`;
    await syncBookingStatus(b.id);
  }
  revalidatePath(`/${slug}`, "layout");
  return { ok: `You're checked in for ${b.tee_time}, hole ${b.start_tee} start. Enjoy your round!` };
}

// ---------- club settings (secretary) ----------

export async function saveBookingSettings(slug: string, _: FormState, form: FormData): Promise<FormState> {
  const { club } = await requireMember(slug, ["admin"]);
  const num = (k: string) => Number(form.get(k));
  const str = (k: string) => String(form.get(k) ?? "").trim();
  const noGuest = parseWindows(str("noGuestTimes"));
  const juniorTimes = parseWindows(str("juniorTimes"));
  const fees = parseCategoryFees(str("greenFees"));
  const bad = [...noGuest.bad, ...juniorTimes.bad, ...fees.bad];
  if (bad.length) return { error: `Could not read: ${bad.map((b) => `"${b}"`).join(", ")}. See the examples under each box.` };
  const rules: Rules = normalizeRules({
    ...club.rules,
    noGuestTimes: noGuest.windows,
    guestMonthlyLimit: num("guestMonthlyLimit"),
    lateGuestRefund: str("lateGuestRefund") !== "0",
    juniorWords: str("juniorWords").split(",").map((s) => s.trim()).filter(Boolean),
    juniorTimes: juniorTimes.windows,
    greenFees: fees.fees,
    buggyCount: num("buggyCount"),
    buggyRate: num("buggyRate"),
    caddieRate: num("caddieRate"),
    waitlistOfferMin: num("waitlistOfferMin"),
    checkinBeforeMin: num("checkinBeforeMin"),
    noShowAfterMin: num("noShowAfterMin"),
    reminderTime: /^\d{2}:\d{2}$/.test(str("reminderTime")) ? str("reminderTime") : club.rules.reminderTime,
  });
  const ints = [rules.guestMonthlyLimit, rules.buggyCount, rules.waitlistOfferMin, rules.checkinBeforeMin, rules.noShowAfterMin];
  if (ints.some((n) => !Number.isInteger(n) || n < 0) || [rules.buggyRate, rules.caddieRate].some((n) => !Number.isFinite(n) || n < 0))
    return { error: "Please check the numbers: they must be whole numbers (use 0 for off)." };
  if (rules.waitlistOfferMin < 5) return { error: "Give the waitlist at least 5 minutes to take a spot." };
  await db()`update clubs set rules = ${db().json(rules as never)} where id = ${club.id}`;
  done(slug);
  return { ok: "Saved." };
}

export async function regenerateTvKey(slug: string) {
  const { club } = await requireMember(slug, ["admin"]);
  await db()`update clubs set tv_key = replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '') where id = ${club.id}`;
  done(slug);
}

// ---------- groups: regular four-balls (members) ----------

export async function saveRegularGroup(slug: string, _: FormState, form: FormData): Promise<FormState> {
  const { club, member } = await requireMember(slug);
  const name = String(form.get("name") ?? "").trim();
  const ids = [...new Set(form.getAll("memberId").map(String).filter((id) => id && id !== member.id))];
  if (!name) return { error: "Give your group a name, for example Sunday four-ball." };
  if (!ids.length) return { error: "Add at least one other member." };
  if (ids.length > club.rules.maxPlayers - 1) return { error: `A group can have at most ${club.rules.maxPlayers} players including you.` };
  const valid = await db()`select id from members where club_id = ${club.id} and active and id in ${db()(ids)}`;
  if (valid.length !== ids.length) return { error: "One of the players is not an active member." };
  await db().begin(async (tx) => {
    const [g] = await tx`insert into player_groups (club_id, name, kind, owner_id) values (${club.id}, ${name}, 'regular', ${member.id}) returning id`;
    for (const id of [member.id, ...ids])
      await tx`insert into player_group_members (club_id, group_id, member_id) values (${club.id}, ${g.id}, ${id})`;
  });
  done(slug);
  return { ok: "Group saved. You can now book it in one tap." };
}

export async function deleteGroup(slug: string, groupId: string) {
  const { club, member } = await requireMember(slug);
  await db()`delete from player_groups where id = ${groupId} and club_id = ${club.id}
    and (owner_id = ${member.id} or ${member.role === "admin"})`;
  done(slug);
}

/** A regular group asks the secretary for the same tee time every week. */
export async function requestStanding(slug: string, groupId: string, _: FormState, form: FormData): Promise<FormState> {
  const { club, member, now } = await requireMember(slug);
  const [g] = await db()`select id, name from player_groups where id = ${groupId} and club_id = ${club.id} and owner_id = ${member.id}`;
  if (!g) return { error: "Group not found." };
  const weekday = Number(form.get("weekday"));
  const time = String(form.get("time") ?? "");
  const tee = String(form.get("tee") ?? "");
  const holes = String(form.get("holes")) === "9" ? 9 : 18;
  let sample = now.date;
  while (weekdayOf(sample) !== weekday) sample = addDays(sample, 1);
  if (!(weekday >= 0 && weekday <= 6) || !slotTimes(club.rules, sample).includes(time) || !club.rules.startTees.includes(tee))
    return { error: "Choose a day and one of the club's tee times." };
  const [open] = await db()`select 1 from standing_requests where group_id = ${g.id} and status = 'pending'`;
  if (open) return { error: "Your group already has a request waiting for the secretary." };
  await db()`insert into standing_requests (club_id, group_id, weekday, tee_time, start_tee, holes)
    values (${club.id}, ${g.id}, ${weekday}, ${time}, ${tee}, ${holes})`;
  done(slug);
  return { ok: `Request sent: ${DAY_NAMES_LONG[weekday]}s at ${time}. The secretary will approve it.` };
}

// ---------- reserved times (secretary) ----------

export async function saveReservedTime(slug: string, _: FormState, form: FormData): Promise<FormState> {
  const { club } = await requireMember(slug, ["admin"]);
  const str = (k: string) => String(form.get(k) ?? "").trim();
  const days = form.getAll("weekday").map(Number).filter((d) => d >= 0 && d <= 6);
  const start = str("start");
  const end = str("end");
  const tee = str("tee") || null;
  let groupId = str("groupId");
  if (!days.length) return { error: "Tick at least one day." };
  if (!/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end) || end <= start) return { error: "The end time must be after the start time." };
  if (!groupId && !str("name")) return { error: "Give the group a name, for example Ladies." };
  await db().begin(async (tx) => {
    if (!groupId) {
      const name = str("name");
      const [g] = await tx`insert into player_groups (club_id, name, kind) values (${club.id}, ${name}, 'reserved') returning id`;
      groupId = g.id;
      const ids = [...new Set(form.getAll("memberId").map(String).filter(Boolean))];
      const valid = ids.length ? await tx`select id from members where club_id = ${club.id} and id in ${tx(ids)}` : [];
      for (const m of valid) await tx`insert into player_group_members (club_id, group_id, member_id) values (${club.id}, ${groupId}, ${m.id})`;
    } else {
      const [g] = await tx`select id from player_groups where id = ${groupId} and club_id = ${club.id}`;
      if (!g) throw new Error("group");
    }
    for (const d of days)
      await tx`insert into reserved_times (club_id, group_id, weekday, start_time, end_time, start_tee)
        values (${club.id}, ${groupId}, ${d}, ${start}, ${end}, ${tee})`;
  });
  done(slug);
  return { ok: "Reserved time saved." };
}

export async function removeReservedTime(slug: string, id: string) {
  const { club } = await requireMember(slug, ["admin"]);
  await db()`delete from reserved_times where id = ${id} and club_id = ${club.id}`;
  // A secretary's group with no reserved times left is no longer needed.
  await db()`delete from player_groups g where g.club_id = ${club.id} and g.kind = 'reserved'
    and not exists (select 1 from reserved_times r where r.group_id = g.id)`;
  done(slug);
}

export async function setGroupMembers(slug: string, groupId: string, form: FormData) {
  const { club } = await requireMember(slug, ["admin"]);
  const add = String(form.get("add") ?? "");
  const remove = String(form.get("remove") ?? "");
  const [g] = await db()`select id from player_groups where id = ${groupId} and club_id = ${club.id}`;
  if (!g) return;
  if (add) {
    const [m] = await db()`select id from members where id = ${add} and club_id = ${club.id}`;
    if (m) await db()`insert into player_group_members (club_id, group_id, member_id) values (${club.id}, ${groupId}, ${m.id}) on conflict do nothing`;
  }
  if (remove) await db()`delete from player_group_members where group_id = ${groupId} and member_id = ${remove}`;
  done(slug);
}

export async function decideStanding(slug: string, requestId: string, approve: boolean) {
  const { club } = await requireMember(slug, ["admin"]);
  const [r] = await db()`
    select s.*, to_char(s.tee_time, 'HH24:MI') as time, g.name, g.owner_id from standing_requests s join player_groups g on g.id = s.group_id
    where s.id = ${requestId} and s.club_id = ${club.id} and s.status = 'pending'`;
  if (!r) return;
  await db().begin(async (tx) => {
    let reservedId: string | null = null;
    if (approve) {
      const end = fromMinutes(toMinutes(r.time) + Math.max(1, club.rules.intervalMin));
      const [rt] = await tx`insert into reserved_times (club_id, group_id, weekday, start_time, end_time, start_tee, holes, auto_book)
        values (${club.id}, ${r.group_id}, ${r.weekday}, ${r.time}, ${end}, ${r.start_tee}, ${r.holes}, true) returning id`;
      reservedId = rt.id;
    }
    await tx`update standing_requests set status = ${approve ? "approved" : "declined"}, reserved_time_id = ${reservedId} where id = ${r.id}`;
    if (r.owner_id)
      await notify(
        {
          clubId: club.id,
          memberId: r.owner_id,
          kind: "standing_slot",
          body: approve
            ? `${club.name}: your weekly tee time for ${r.name} (${DAY_NAMES_LONG[r.weekday]}s at ${r.time}, hole ${r.start_tee} start) is approved. The app books it for your group each week as soon as the day opens.`
            : `${club.name}: sorry, the club could not give ${r.name} a weekly tee time on ${DAY_NAMES_LONG[r.weekday]}s at ${r.time}. Please speak to the secretary.`,
        },
        tx,
      );
  });
  if (approve) await runStandingBookings(club.id, new Date().toISOString());
  done(slug);
}

// ---------- profile and privacy ----------

const PHOTO = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

export async function saveProfile(slug: string, _: FormState, form: FormData): Promise<FormState> {
  const { club, member } = await requireMember(slug);
  const email = String(form.get("email") ?? "").trim();
  const showPhone = form.get("showPhone") === "on";
  const photo = String(form.get("photo") ?? "");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "That email address does not look right." };
  if (photo && photo !== "remove" && (!PHOTO.test(photo) || photo.length > 140_000))
    return { error: "Please choose a smaller photo (JPEG or PNG)." };
  await db()`update members set email = ${email || null}, show_phone = ${showPhone}
    ${photo ? db()`, photo = ${photo === "remove" ? null : photo}` : db()``}
    where id = ${member.id} and club_id = ${club.id}`;
  done(slug);
  return { ok: "Profile saved." };
}

export async function requestChange(slug: string, _: FormState, form: FormData): Promise<FormState> {
  const { club, member } = await requireMember(slug);
  const details = String(form.get("details") ?? "").trim();
  if (!details) return { error: "Tell the club what to change, for example your new mobile number." };
  await db()`insert into member_requests (club_id, member_id, kind, details) values (${club.id}, ${member.id}, 'change', ${details.slice(0, 500)})`;
  done(slug);
  return { ok: "Sent to the club. The secretary will update your details." };
}

export async function requestDeletion(slug: string): Promise<FormState> {
  const { club, member } = await requireMember(slug);
  const [open] = await db()`select 1 from member_requests where member_id = ${member.id} and kind = 'delete' and status = 'open'`;
  if (!open)
    await db()`insert into member_requests (club_id, member_id, kind, details) values (${club.id}, ${member.id}, 'delete', 'Delete my personal data')`;
  done(slug);
  return { ok: "Your request has been sent to the club secretary. You'll get a WhatsApp when it is done." };
}

export async function acceptConsent(slug: string) {
  const { club, member } = await requireMember(slug);
  await db()`update members set consent_at = now() where id = ${member.id} and club_id = ${club.id} and consent_at is null`;
  done(slug);
}

/** Secretary handles a member's request. "anonymise" deletes personal data but keeps bills and payments. */
export async function handleRequest(slug: string, requestId: string, action: "done" | "declined" | "anonymise") {
  const { club, member } = await requireMember(slug, ["admin"]);
  const [r] = await db()`select * from member_requests where id = ${requestId} and club_id = ${club.id} and status = 'open'`;
  if (!r) return;
  await db().begin(async (tx) => {
    if (action === "anonymise") {
      if (r.member_id === member.id) return;
      await notify(
        {
          clubId: club.id,
          memberId: r.member_id,
          kind: "data_deleted",
          body: `${club.name}: as you asked, your personal data has been deleted from the club app. Bills and payments are kept as the law requires.`,
        },
        tx,
      );
      let phone = "";
      for (let i = 0; ; i++) {
        phone = placeholderPhone(r.member_id, i);
        const [clash] = await tx`select 1 from members where club_id = ${club.id} and phone = ${phone}`;
        if (!clash) break;
      }
      await tx`update members set name = 'Deleted member', phone = ${phone}, email = null, photo = null, show_phone = false,
        active = false, anonymised_at = now() where id = ${r.member_id} and club_id = ${club.id}`;
      await tx`update messages set phone = ${phone} where member_id = ${r.member_id} and kind <> 'data_deleted'`;
      await tx`delete from player_group_members where member_id = ${r.member_id}`;
      await tx`update waitlist set status = 'left' where member_id = ${r.member_id} and status in ('waiting', 'offered')`;
    }
    await tx`update member_requests set status = ${action === "declined" ? "declined" : "done"}, handled_by = ${member.id}, handled_at = now()
      where id = ${r.id}`;
  });
  done(slug);
}
