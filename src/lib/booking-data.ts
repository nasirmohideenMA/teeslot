import "server-only";
import type postgres from "postgres";
import { headers } from "next/headers";
import { db } from "./db";
import { dayBlocks, dayBookings, type Booking, type Club } from "./data";
import { addCharge, creditCharge, creditGuests } from "./ledger";
import { rupeesToPaise } from "./billing";
import { notify, type Outgoing } from "./notify";
import { blockFor, fromMinutes, minutesUntil, slotTimes, type Block } from "./rules";
import { clubNow, formatDate, formatTime } from "./time";
import { buggiesFree, greenFeeFor, guestKey, offersToMake, weekdayOf, type BuggyUse, type SummaryRow } from "./booking";

type Sql = postgres.Sql | postgres.TransactionSql;

export type Slot = { date: string; time: string; tee: string };

/** The app's address for links in WhatsApp messages (APP_URL, or the address of this request). */
export async function baseUrl(): Promise<string> {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, "");
  try {
    const h = await headers();
    const host = h.get("x-forwarded-host") ?? h.get("host");
    if (host) return `${h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https")}://${host}`;
  } catch {
    // outside a request
  }
  return "";
}

export const when = (date: string, time: string) => `${formatDate(date, "long")}, ${formatTime(time)}`;

// ---------- reserved times and groups ----------

export type ReservedTime = {
  id: string;
  group_id: string;
  group_name: string;
  weekday: number;
  start_time: string;
  end_time: string;
  start_tee: string | null;
  holes: number;
  auto_book: boolean;
  member_ids: string[];
};

export async function reservedTimes(clubId: string, weekday?: number): Promise<ReservedTime[]> {
  return (await db()`
    select r.id, r.group_id, g.name as group_name, r.weekday, to_char(r.start_time, 'HH24:MI') as start_time,
           to_char(r.end_time, 'HH24:MI') as end_time, r.start_tee, r.holes, r.auto_book,
           coalesce((select array_agg(x.member_id) from player_group_members x where x.group_id = g.id), '{}') as member_ids
    from reserved_times r join player_groups g on g.id = r.group_id
    where r.club_id = ${clubId} ${weekday == null ? db()`` : db()`and r.weekday = ${weekday}`}
    order by r.weekday, r.start_time`) as unknown as ReservedTime[];
}

/** The reserved time covering a tee time on a date, if any. */
export function reservedAt(list: ReservedTime[], date: string, time: string, tee: string): ReservedTime | undefined {
  const day = weekdayOf(date);
  return list.find(
    (r) =>
      r.weekday === day &&
      (r.start_tee == null || r.start_tee === tee) &&
      blockFor([{ start_time: r.start_time, end_time: r.end_time, start_tee: r.start_tee, reason: "" }], time, tee),
  );
}

export type Group = { id: string; name: string; kind: "reserved" | "regular"; owner_id: string | null; members: { id: string; name: string }[] };

export async function groupsOf(clubId: string, opts: { kind: "reserved" | "regular"; ownerId?: string }): Promise<Group[]> {
  return (await db()`
    select g.id, g.name, g.kind, g.owner_id,
           coalesce(json_agg(json_build_object('id', m.id, 'name', m.name) order by m.name) filter (where m.id is not null), '[]') as members
    from player_groups g
    left join player_group_members x on x.group_id = g.id
    left join members m on m.id = x.member_id and m.active
    where g.club_id = ${clubId} and g.kind = ${opts.kind} ${opts.ownerId ? db()`and g.owner_id = ${opts.ownerId}` : db()``}
    group by g.id order by g.name`) as unknown as Group[];
}

// ---------- guests ----------

/** For each guest, how many times they already play as a guest in that month (live bookings). */
export async function guestMonthCounts(
  clubId: string,
  date: string,
  guests: { name: string; phone?: string | null }[],
  excludeBookingId?: string,
): Promise<number[]> {
  if (!guests.length) return [];
  const month = date.slice(0, 7);
  const rows = await db()`
    select p.guest_name, p.guest_phone from booking_players p join bookings b on b.id = p.booking_id
    where b.club_id = ${clubId} and b.status <> 'cancelled' and p.guest_name is not null
      and to_char(b.play_date, 'YYYY-MM') = ${month}
      ${excludeBookingId ? db()`and b.id <> ${excludeBookingId}` : db()``}`;
  // A guest booked without a phone is matched by name alone, so match either way.
  return guests.map((g) => {
    const full = guestKey(g.name, g.phone);
    const nameOnly = guestKey(g.name);
    return rows.filter((r) => {
      const k = guestKey(r.guest_name, r.guest_phone);
      return k === full || (!g.phone && guestKey(r.guest_name) === nameOnly) || (!r.guest_phone && k === nameOnly);
    }).length;
  });
}

// ---------- buggies ----------

export async function dayBuggyUse(clubId: string, date: string, excludeBookingId?: string): Promise<BuggyUse[]> {
  return (await db()`
    select to_char(tee_time, 'HH24:MI') as time, holes, buggies from bookings
    where club_id = ${clubId} and play_date = ${date} and status <> 'cancelled' and buggies > 0
      ${excludeBookingId ? db()`and id <> ${excludeBookingId}` : db()``}`) as unknown as BuggyUse[];
}

export async function freeBuggies(club: Club, date: string, time: string, holes: number) {
  if (club.rules.buggyCount <= 0) return 0;
  return buggiesFree(club.rules.buggyCount, await dayBuggyUse(club.id, date), time, holes);
}

// ---------- charges for green fees, buggies and caddies ----------

/** Green fee for each member player whose category pays one, and buggy/caddie charges. Skips anything already charged. */
export async function chargeBookingExtras(tx: Sql, club: Club, today: string, bookingId: string) {
  const [b] = await tx`
    select b.id, to_char(b.play_date, 'YYYY-MM-DD') as play_date, to_char(b.tee_time, 'HH24:MI') as tee_time,
           b.buggies, b.caddies, b.booked_by, coalesce(m.family_of, m.id) as account_id
    from bookings b join members m on m.id = b.booked_by where b.id = ${bookingId}`;
  if (!b) return;
  const label = `${b.play_date} ${b.tee_time}`;
  const players = await tx`
    select p.id, m.id as member_id, m.name, m.category, coalesce(m.family_of, m.id) as account_id
    from booking_players p join members m on m.id = p.member_id
    where p.booking_id = ${bookingId}
      and not exists (select 1 from charges c where c.booking_player_id = p.id and c.kind = 'green_fee'
                      and not exists (select 1 from charges x where x.credit_for = c.id))`;
  for (const p of players) {
    const fee = greenFeeFor(club.rules, p.category, b.play_date);
    if (fee <= 0) continue;
    await addCharge(tx, club, today, {
      accountId: p.account_id,
      memberId: p.member_id,
      kind: "green_fee",
      description: `Green fee (${p.category}): ${p.name}, ${label}`,
      amount: rupeesToPaise(fee),
      dueDate: b.play_date,
      bookingPlayerId: p.id,
    });
  }
  for (const [kind, n, rate, word] of [
    ["buggy", b.buggies, club.rules.buggyRate, "Buggy"],
    ["caddie", b.caddies, club.rules.caddieRate, "Caddie"],
  ] as const) {
    if (n <= 0 || rate <= 0) continue;
    const [done] = await tx`select 1 from charges c where c.booking_id = ${bookingId} and c.kind = ${kind}
      and not exists (select 1 from charges x where x.credit_for = c.id)`;
    if (done) continue;
    const id = await addCharge(tx, club, today, {
      accountId: b.account_id,
      memberId: b.booked_by,
      kind,
      description: `${word}${n > 1 ? ` x${n}` : ""}, ${label}`,
      amount: rupeesToPaise(rate * n),
      dueDate: b.play_date,
    });
    await tx`update charges set booking_id = ${bookingId} where id = ${id}`;
  }
}

/** Credit green fees of players leaving (or of the whole booking), and buggy/caddie charges when the booking is cancelled. */
export async function creditBookingExtras(
  tx: Sql,
  club: Club,
  today: string,
  opts: { bookingId?: string; playerIds?: string[] },
  reason: string,
  by?: string,
) {
  const rows = opts.bookingId
    ? await tx`
        select c.id from charges c
        where c.club_id = ${club.id} and (
          (c.booking_id = ${opts.bookingId} and c.kind in ('buggy', 'caddie'))
          or (c.kind = 'green_fee' and c.booking_player_id in (select id from booking_players where booking_id = ${opts.bookingId})))`
    : opts.playerIds?.length
      ? await tx`select c.id from charges c where c.club_id = ${club.id} and c.kind = 'green_fee' and c.booking_player_id in ${tx(opts.playerIds)}`
      : [];
  for (const r of rows) await creditCharge(tx, club, today, r.id, reason, by);
}

// ---------- waitlist ----------

/** Active waitlist offers on a slot held for members other than this one. */
export async function heldForOthers(sql: Sql, clubId: string, s: Slot, memberId: string) {
  const [r] = await sql`
    select count(*)::int as n from waitlist
    where club_id = ${clubId} and play_date = ${s.date} and tee_time = ${s.time} and start_tee = ${s.tee}
      and status = 'offered' and offer_until > now() and member_id <> ${memberId}`;
  return r.n as number;
}

/** The member took a spot: close their waitlist entry for this slot. */
export async function markWaitlistTaken(sql: Sql, clubId: string, s: Slot, memberIds: string[]) {
  if (!memberIds.length) return;
  await sql`update waitlist set status = 'taken'
    where club_id = ${clubId} and play_date = ${s.date} and tee_time = ${s.time} and start_tee = ${s.tee}
      and member_id in ${sql(memberIds)} and status in ('waiting', 'offered')`;
}

/**
 * Bring a slot's waitlist up to date: end expired holds, and offer each free spot to the next member in line.
 * Safe to call any number of times.
 */
export async function refreshWaitlist(tx: Sql, club: Club, s: Slot, at: Date = new Date()) {
  const now = clubNow(club.timezone, at);
  const slotWhere = tx`club_id = ${club.id} and play_date = ${s.date} and tee_time = ${s.time} and start_tee = ${s.tee}`;
  await tx`update waitlist set status = 'expired' where ${slotWhere} and status = 'offered' and offer_until <= ${at}`;
  if (minutesUntil(now, s.date, s.time) <= 0) {
    await tx`update waitlist set status = 'expired' where ${slotWhere} and status in ('waiting', 'offered')`;
    return 0;
  }
  const blocks = (await tx`
    select to_char(start_time, 'HH24:MI') as start_time, to_char(end_time, 'HH24:MI') as end_time, start_tee, reason
    from blocks where club_id = ${club.id} and play_date = ${s.date}`) as unknown as Block[];
  if (blockFor(blocks, s.time, s.tee)) return 0;
  const [{ players }] = await tx`
    select count(p.id)::int as players from bookings b join booking_players p on p.booking_id = b.id
    where b.club_id = ${club.id} and b.play_date = ${s.date} and b.tee_time = ${s.time} and b.start_tee = ${s.tee}
      and b.status <> 'cancelled'`;
  const waiting = await tx`select id, member_id from waitlist where ${slotWhere} and status = 'waiting'
    order by created_at for update skip locked`;
  const [{ offered }] = await tx`select count(*)::int as offered from waitlist where ${slotWhere} and status = 'offered'`;
  const n = offersToMake(club.rules.maxPlayers, players, offered, waiting.length);
  if (!n) return 0;
  const until = new Date(at.getTime() + club.rules.waitlistOfferMin * 60_000);
  const base = await baseUrl();
  const untilText = formatTime(fromMinutes(clubNow(club.timezone, until).minutes));
  for (const w of waiting.slice(0, n)) {
    await tx`update waitlist set status = 'offered', offered_at = ${at}, offer_until = ${until} where id = ${w.id}`;
    await notify(
      {
        clubId: club.id,
        memberId: w.member_id,
        kind: "waitlist_offer",
        body:
          `${club.name}: a spot is free on ${when(s.date, s.time)} (hole ${s.tee} start), and you are first on the waitlist. ` +
          `It is held for you until ${untilText}. Take it here: ${base}/${club.slug}/slot?date=${s.date}&time=${s.time}&tee=${s.tee}`,
      },
      tx,
    );
  }
  return n;
}

// ---------- messages ----------

export async function notifyBooked(tx: Sql, club: Club, b: Pick<Booking, "id" | "play_date" | "tee_time" | "start_tee" | "holes">, bookerId: string, bookerName: string, memberIds: string[], madeByName?: string) {
  const base = await baseUrl();
  const link = `${base}/${club.slug}/bookings/${b.id}`;
  const what = `${when(b.play_date, b.tee_time)}, hole ${b.start_tee} start, ${b.holes} holes`;
  const msgs: Outgoing[] = memberIds.map((id) =>
    id === bookerId
      ? {
          clubId: club.id,
          memberId: id,
          kind: "booking_confirmed",
          body: `${club.name}: your tee time is booked${madeByName ? ` (by ${madeByName})` : ""}. ${what}. Details: ${link}`,
        }
      : {
          clubId: club.id,
          memberId: id,
          kind: "booking_added",
          body: `${club.name}: ${bookerName} added you to a tee time on ${what}. Can't make it? Drop out in My bookings: ${link}`,
        },
  );
  await notify(msgs, tx);
}

export async function notifyCancelled(tx: Sql, club: Club, b: Booking, reason?: string) {
  const ids = b.players.map((p) => p.member_id).filter((x): x is string => !!x);
  await notify(
    ids.map((id) => ({
      clubId: club.id,
      memberId: id,
      kind: reason ? "course_closed" : "booking_cancelled",
      body: reason
        ? `${club.name}: sorry, the course is closed on ${when(b.play_date, b.tee_time)} (${reason}). Your tee time is cancelled and any fees are credited back.`
        : `${club.name}: the tee time on ${when(b.play_date, b.tee_time)} (hole ${b.start_tee} start) has been cancelled.`,
    })),
    tx,
  );
}

/** Cancel a booking: credit every fee on it, tell the players, and offer the spots to the waitlist. */
export async function cancelBookingNow(
  club: Club,
  b: Booking,
  today: string,
  opts: { by?: string; reason?: string; closure?: boolean },
) {
  await db().begin(async (tx) => {
    const [done] = await tx`update bookings set status = 'cancelled', cancelled_at = now(), cancel_reason = ${opts.reason ?? null}
      where id = ${b.id} and status <> 'cancelled' returning id`;
    if (!done) return;
    const label = opts.closure ? `Course closed: ${opts.reason}` : "Booking cancelled";
    const guestIds = b.players.filter((p) => p.is_guest).map((p) => p.id);
    await creditGuests(tx, club, today, guestIds, label, opts.by);
    await creditBookingExtras(tx, club, today, { bookingId: b.id }, label, opts.by);
    await notifyCancelled(tx, club, b, opts.closure ? opts.reason : undefined);
    if (!opts.closure) await refreshWaitlist(tx, club, { date: b.play_date, time: b.tee_time, tee: b.start_tee });
  });
}


// ---------- check-in ----------

/** Today's check-in code for the club's QR poster. Changes every day; only the server knows the key. */
export async function checkinCode(key: string, date: string): Promise<string> {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(`checkin:${date}`)));
  return [...sig.slice(0, 8)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** The member's live booking today they could check in to (nearest tee time first). */
export async function todaysBookingFor(clubId: string, memberId: string, date: string) {
  return (await db()`
    select b.id, to_char(b.tee_time, 'HH24:MI') as tee_time, b.start_tee, p.id as player_id, p.arrived_at is not null as arrived
    from bookings b join booking_players p on p.booking_id = b.id
    where b.club_id = ${clubId} and b.play_date = ${date} and b.status <> 'cancelled' and p.member_id = ${memberId}
    order by b.tee_time`) as unknown as { id: string; tee_time: string; start_tee: string; player_id: string; arrived: boolean }[];
}

// ---------- printable day sheet ----------

export type SheetLine = {
  time: string;
  tee: string;
  players: string;
  holes: string;
  buggies: number;
  caddies: number;
  bookedBy: string;
  note: string;
};

/** Every tee time of a day with who plays, for the printed sheet and CSV kept for internet outages. */
export async function daySheet(club: Club, date: string): Promise<SheetLine[]> {
  const [bookings, blocks, reserved] = await Promise.all([
    dayBookings(club.id, date),
    dayBlocks(club.id, date),
    reservedTimes(club.id, weekdayOf(date)),
  ]);
  const out: SheetLine[] = [];
  for (const time of slotTimes(club.rules, date)) {
    for (const tee of club.rules.startTees) {
      const b = bookings.find((x) => x.tee_time === time && x.start_tee === tee);
      const block = blockFor(blocks, time, tee);
      const res = reservedAt(reserved, date, time, tee);
      out.push({
        time,
        tee,
        players: b ? b.players.map((p) => (p.is_guest ? `${p.name} (guest)` : p.name)).join(", ") : "",
        holes: b ? String(b.holes) : "",
        buggies: b?.buggies ?? 0,
        caddies: b?.caddies ?? 0,
        bookedBy: b?.booked_by_name ?? "",
        note: block ? `Blocked: ${block.reason}` : (b?.notes ?? (res ? `Reserved: ${res.group_name}` : "")),
      });
    }
  }
  return out;
}

// ---------- monthly summary ----------

/** Live bookings of a month with member and guest counts and guest fees (paise), not counting no-shows. */
export async function monthRows(clubId: string, month: string) {
  return (await db()`
    select to_char(b.play_date, 'YYYY-MM-DD') as play_date, to_char(b.tee_time, 'HH24:MI') as tee_time,
           count(p.id) filter (where p.member_id is not null and p.no_show_at is null)::int as members,
           count(p.id) filter (where p.member_id is null and p.no_show_at is null)::int as guests,
           coalesce((select sum(c.total) from charges c join booking_players x on x.id = c.booking_player_id
                     where x.booking_id = b.id and c.kind = 'guest_fee'
                       and not exists (select 1 from charges y where y.credit_for = c.id)), 0)::int as guest_fees
    from bookings b left join booking_players p on p.booking_id = b.id
    where b.club_id = ${clubId} and b.status <> 'cancelled' and to_char(b.play_date, 'YYYY-MM') = ${month}
    group by b.id order by b.play_date, b.tee_time`) as unknown as SummaryRow[];
}

/** Guests and guest fees (paise) for each of the last 12 months up to this one. */
export async function guestMonths(clubId: string, month: string) {
  return (await db()`
    select to_char(b.play_date, 'YYYY-MM') as month, count(p.id)::int as guests,
           coalesce(sum((select sum(c.total) from charges c where c.booking_player_id = p.id and c.kind = 'guest_fee'
                         and not exists (select 1 from charges y where y.credit_for = c.id))), 0)::int as fees
    from bookings b join booking_players p on p.booking_id = b.id
    where b.club_id = ${clubId} and b.status <> 'cancelled' and p.member_id is null
      and b.play_date >= (${month + "-01"}::date - interval '11 months') and b.play_date < (${month + "-01"}::date + interval '1 month')
    group by 1 order by 1`) as unknown as { month: string; guests: number; fees: number }[];
}
