import "server-only";
import { db } from "../db";
import { getBooking, memberDayCounts, type Club } from "../data";
import { normalizeRules, addDays, blockFor, bookableDates, minutesUntil, toMinutes, type Block } from "../rules";
import { normalizeBilling } from "../billing";
import { notify } from "../notify";
import { clubNow } from "../time";
import { weekdayOf } from "../booking";
import { baseUrl, chargeBookingExtras, notifyBooked, refreshWaitlist, when } from "../booking-data";

async function clubById(clubId: string): Promise<Club | null> {
  const [row] = await db()`select * from clubs where id = ${clubId}`;
  if (!row) return null;
  return { ...(row as unknown as Club), rules: normalizeRules(row.rules), billing: normalizeBilling(row.billing) };
}

/**
 * Scheduled booking work for one club. Safe to run as often as you like (every 15 minutes):
 * each message is sent once, because the booking is marked in the same transaction.
 */
export async function runBookingJobs(clubId: string, nowISO: string) {
  const club = await clubById(clubId);
  if (!club) return {};
  const at = new Date(nowISO);
  const now = clubNow(club.timezone, at);
  const base = await baseUrl();
  const out = { reminders: 0, scoreNudges: 0, waitlistOffers: 0, standing: 0 };

  // 1. Reminder the evening before, from about 7 PM.
  if (now.minutes >= toMinutes(club.rules.reminderTime)) {
    const tomorrow = addDays(now.date, 1);
    const due = await db()`select id from bookings where club_id = ${club.id} and play_date = ${tomorrow}
      and status <> 'cancelled' and reminder_sent_at is null`;
    for (const { id } of due) {
      const b = await getBooking(club.id, id);
      if (!b) continue;
      const names = b.players.map((p) => p.name).join(", ");
      const sent = await db().begin(async (tx) => {
        const [claim] = await tx`update bookings set reminder_sent_at = now() where id = ${id} and reminder_sent_at is null returning id`;
        if (!claim) return false;
        await notify(
          b.players
            .filter((p) => p.member_id)
            .map((p) => ({
              clubId: club.id,
              memberId: p.member_id,
              kind: "reminder",
              body: `${club.name}: reminder, you tee off tomorrow, ${when(b.play_date, b.tee_time)}, hole ${b.start_tee} start (${b.holes} holes). Group: ${names}. Can't make it? ${base}/${club.slug}/bookings/${b.id}`,
            })),
          tx,
        );
        return true;
      });
      if (sent) out.reminders++;
    }
  }

  // 2. After the round: ask players to enter their score (rounds from the last 3 days).
  const finished = await db()`select id from bookings where club_id = ${club.id} and play_date < ${now.date}
    and play_date >= ${addDays(now.date, -3)} and status <> 'cancelled' and score_nudge_sent_at is null`;
  for (const { id } of finished) {
    const b = await getBooking(club.id, id);
    if (!b) continue;
    const sent = await db().begin(async (tx) => {
      const [claim] = await tx`update bookings set score_nudge_sent_at = now() where id = ${id} and score_nudge_sent_at is null returning id`;
      if (!claim) return false;
      await notify(
        b.players
          .filter((p) => p.member_id && !p.no_show)
          .map((p) => ({
            clubId: club.id,
            memberId: p.member_id,
            kind: "score_nudge",
            body: `${club.name}: how did you play on ${when(b.play_date, b.tee_time)}? Enter your score: ${base}/${club.slug}/scores/new?booking=${b.id}`,
          })),
        tx,
      );
      return true;
    });
    if (sent) out.scoreNudges++;
  }

  // 3. Waitlists: end expired holds and pass free spots to the next member in line.
  const slots = await db()`
    select distinct to_char(play_date, 'YYYY-MM-DD') as date, to_char(tee_time, 'HH24:MI') as time, start_tee as tee
    from waitlist where club_id = ${club.id} and status in ('waiting', 'offered')`;
  for (const s of slots) {
    out.waitlistOffers += await db().begin((tx) => refreshWaitlist(tx, club, { date: s.date, time: s.time, tee: s.tee }, at));
  }

  // 4. Standing weekly slots of regular groups.
  out.standing = await runStandingBookings(club.id, nowISO, club);
  return out;
}

/** Book each approved standing slot for every open day it falls on. One attempt per slot and date. */
export async function runStandingBookings(clubId: string, nowISO: string, loaded?: Club) {
  const club = loaded ?? (await clubById(clubId));
  if (!club) return 0;
  const now = clubNow(club.timezone, new Date(nowISO));
  const slots = await db()`
    select r.id, r.group_id, g.name, g.owner_id, r.weekday, to_char(r.start_time, 'HH24:MI') as time, r.start_tee, r.holes
    from reserved_times r join player_groups g on g.id = r.group_id
    where r.club_id = ${club.id} and r.auto_book and r.start_tee is not null`;
  let booked = 0;
  for (const s of slots) {
    for (const date of bookableDates(club.rules, now)) {
      if (weekdayOf(date) !== s.weekday || minutesUntil(now, date, s.time) <= 0) continue;
      const [tried] = await db()`select 1 from standing_runs where reserved_time_id = ${s.id} and play_date = ${date}`;
      if (tried) continue;
      const members = await db()`
        select m.id, m.name from player_group_members x join members m on m.id = x.member_id
        where x.group_id = ${s.group_id} and m.active order by m.id = ${s.owner_id} desc, m.name`;
      const counts = await memberDayCounts(club.id, date, members.map((m) => m.id as string));
      const result = await db().begin(async (tx) => {
        const [claim] = await tx`insert into standing_runs (club_id, reserved_time_id, play_date) values (${club.id}, ${s.id}, ${date})
          on conflict do nothing returning reserved_time_id`;
        if (!claim) return null; // already tried for this date
        const free = members.filter((m) => club.rules.maxBookingsPerDay <= 0 || (counts.get(m.id) ?? 0) < club.rules.maxBookingsPerDay)
          .slice(0, club.rules.maxPlayers);
        const blocks = (await tx`
          select to_char(start_time, 'HH24:MI') as start_time, to_char(end_time, 'HH24:MI') as end_time, start_tee, reason
          from blocks where club_id = ${club.id} and play_date = ${date}`) as unknown as Block[];
        const [taken] = await tx`select 1 from bookings where club_id = ${club.id} and play_date = ${date} and tee_time = ${s.time}
          and start_tee = ${s.start_tee} and status <> 'cancelled'`;
        const problem = !free.length ? "everyone in the group already has a booking that day"
          : taken ? "the tee time was already booked"
          : blockFor(blocks, s.time, s.start_tee) ? "the course is closed then" : null;
        if (problem) {
          await tx`update standing_runs set note = ${problem} where reserved_time_id = ${s.id} and play_date = ${date}`;
          if (s.owner_id)
            await notify(
              { clubId: club.id, memberId: s.owner_id, kind: "standing_slot",
                body: `${club.name}: we could not book ${s.name}'s weekly tee time on ${when(date, s.time)}: ${problem}. Please call the desk.` },
              tx,
            );
          return null;
        }
        const booker = free[0];
        const [b] = await tx`
          insert into bookings (club_id, play_date, tee_time, start_tee, booked_by, made_by, notes, holes, reserved_time_id)
          values (${club.id}, ${date}, ${s.time}, ${s.start_tee}, ${booker.id}, ${booker.id}, ${`Weekly: ${s.name}`}, ${s.holes}, ${s.id})
          returning id`;
        for (const m of free) await tx`insert into booking_players (booking_id, member_id) values (${b.id}, ${m.id})`;
        await tx`update standing_runs set booking_id = ${b.id} where reserved_time_id = ${s.id} and play_date = ${date}`;
        await chargeBookingExtras(tx, club, now.date, b.id);
        await notifyBooked(
          tx,
          club,
          { id: b.id, play_date: date, tee_time: s.time, start_tee: s.start_tee, holes: s.holes },
          booker.id,
          booker.name,
          free.map((m) => m.id as string),
          `your weekly ${s.name} slot`,
        );
        return b.id as string;
      });
      if (result) booked++;
    }
  }
  return booked;
}
