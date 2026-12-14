"use server";

import { revalidatePath } from "next/cache";
import { db } from "./db";
import { requireMember } from "./data";
import { confirmerFor, groupReady, playOrder } from "./play";
import { inGroup, liveCard, type LiveCard } from "./play-data";

type NewPlayer = { memberId?: string; guestName?: string };

/** Start a round: one shared card for the group. Anyone on it can score; everyone sees it live. */
export async function startGroup(
  slug: string,
  s: { tee: string; holes: number; nine: number; start: number; bookingId?: string | null; players: NewPlayer[] },
): Promise<{ id?: string; error?: string }> {
  const { club, member, now } = await requireMember(slug);
  const sql = db();
  const holes = s.holes === 9 ? 9 : 18;
  const nine = holes === 9 && s.nine === 10 ? 10 : 1;
  const order = playOrder({ holes, nine, start: 1 });
  const start = order.includes(Number(s.start)) ? Number(s.start) : order[0];
  const [tee] = await sql`select id from tee_sets where id = ${s.tee} and club_id = ${club.id} and active`;
  if (!tee) return { error: "Choose the tees." };
  const others = (s.players ?? []).slice(0, 7);
  const memberIds = [...new Set(others.map((p) => p.memberId).filter((x): x is string => !!x && x !== member.id))];
  if (memberIds.length) {
    const found = await sql`select id from members where club_id = ${club.id} and active and id = any(${memberIds})`;
    if (found.length !== memberIds.length) return { error: "One of the players isn't on the member list." };
  }
  const guests = others.map((p) => p.guestName?.trim()).filter((x): x is string => !!x).map((x) => x.slice(0, 60));
  let bookingId: string | null = s.bookingId || null;
  if (bookingId) {
    const [b] = await sql`select 1 from bookings b where b.id = ${bookingId} and b.club_id = ${club.id}
      and exists (select 1 from booking_players p where p.booking_id = b.id and p.member_id = ${member.id})`;
    if (!b) bookingId = null;
  }
  const id = await sql.begin(async (tx) => {
    // A new round takes this member off any card still being played. The others on it carry on;
    // a card with no member left on it is dropped.
    const left = await tx`delete from play_players p using play_groups g where p.group_id = g.id and g.status = 'playing'
      and p.member_id = ${member.id} and g.club_id = ${club.id} returning g.id`;
    for (const l of left)
      await tx`update play_groups set status = 'abandoned' where id = ${l.id} and status = 'playing'
        and not exists (select 1 from play_players where group_id = ${l.id} and member_id is not null)`;
    const [g] = await tx`
      insert into play_groups (club_id, played_on, tee_set_id, holes, nine, start_hole, booking_id, created_by)
      values (${club.id}, ${now.date}, ${tee.id}, ${holes}, ${nine}, ${start}, ${bookingId}, ${member.id}) returning id`;
    let pos = 0;
    for (const m of [member.id, ...memberIds])
      await tx`insert into play_players (club_id, group_id, member_id, position) values (${club.id}, ${g.id}, ${m}, ${pos++})`;
    for (const name of guests)
      await tx`insert into play_players (club_id, group_id, guest_name, position) values (${club.id}, ${g.id}, ${name}, ${pos++})`;
    return g.id as string;
  });
  revalidatePath(`/${slug}/golf`);
  return { id };
}

async function playerOf(slug: string, groupId: string) {
  const r = await requireMember(slug);
  if (!/^[0-9a-f-]{36}$/i.test(groupId) || !(await inGroup(groupId, r.member.id))) return null;
  return r;
}

/** The latest card, for phones checking every few seconds. */
export async function fetchCard(slug: string, groupId: string): Promise<LiveCard | null> {
  const r = await playerOf(slug, groupId);
  if (!r) return null;
  return liveCard(r.club.id, groupId);
}

/** Save one hole for any players on the card. Safe to send again (e.g. after a lost signal). */
export async function saveHoleScores(
  slug: string,
  groupId: string,
  hole: number,
  rows: { playerId: string; strokes: number | null; putts: number | null; assumed?: boolean }[],
): Promise<{ card?: LiveCard; error?: string }> {
  const r = await playerOf(slug, groupId);
  if (!r) return { error: "You're not on this card." };
  const sql = db();
  const [g] = await sql`select status, holes, nine from play_groups where id = ${groupId}`;
  if (g?.status !== "playing") return { error: "This round is finished." };
  if (!playOrder({ holes: g.holes, nine: g.nine, start: 1 }).includes(hole)) return { error: "That hole isn't part of this round." };
  const players = new Set((await sql`select id from play_players where group_id = ${groupId}`).map((p) => p.id as string));
  await sql.begin(async (tx) => {
    for (const row of rows) {
      if (!players.has(row.playerId)) continue;
      if (row.strokes == null) {
        await tx`delete from play_scores where player_id = ${row.playerId} and hole = ${hole} and entered_by = ${r.member.id}`;
        continue;
      }
      const strokes = Math.max(1, Math.min(20, Math.round(row.strokes)));
      const putts = row.putts == null ? null : Math.max(0, Math.min(10, strokes, Math.round(row.putts)));
      await tx`
        insert into play_scores (club_id, player_id, hole, entered_by, strokes, putts, assumed)
        values (${r.club.id}, ${row.playerId}, ${hole}, ${r.member.id}, ${strokes}, ${putts}, ${row.assumed === true})
        on conflict (player_id, hole, entered_by) do update set strokes = excluded.strokes, putts = excluded.putts,
          assumed = excluded.assumed, updated_at = now()`;
    }
  });
  return { card: (await liveCard(r.club.id, groupId)) ?? undefined };
}

/** Two people entered different strokes: the group agrees on one, and it replaces both. */
export async function agreeHole(slug: string, groupId: string, playerId: string, hole: number, strokes: number): Promise<{ card?: LiveCard; error?: string }> {
  const r = await playerOf(slug, groupId);
  if (!r) return { error: "You're not on this card." };
  const sql = db();
  const [p] = await sql`select p.id from play_players p join play_groups g on g.id = p.group_id
    where p.id = ${playerId} and p.group_id = ${groupId} and g.status = 'playing'`;
  if (!p || !(Number.isInteger(hole) && hole >= 1 && hole <= 18) || !(Number.isInteger(strokes) && strokes >= 1 && strokes <= 20))
    return { error: "Can't change that score." };
  await sql.begin(async (tx) => {
    const [mine] = await tx`select putts from play_scores where player_id = ${playerId} and hole = ${hole}
      order by (entered_by = ${r.member.id}) desc, updated_at desc limit 1`;
    await tx`delete from play_scores where player_id = ${playerId} and hole = ${hole}`;
    await tx`insert into play_scores (club_id, player_id, hole, entered_by, strokes, putts)
      values (${r.club.id}, ${playerId}, ${hole}, ${r.member.id}, ${strokes}, ${mine?.putts == null ? null : Math.min(mine.putts, strokes)})`;
  });
  return { card: (await liveCard(r.club.id, groupId)) ?? undefined };
}

/**
 * Finish: each member's round goes to their scores, waiting for a playing partner to confirm.
 * A member with no other member in the group (only guests) goes straight to the secretary.
 */
export async function finishGroup(slug: string, groupId: string): Promise<{ ok?: true; error?: string }> {
  const r = await playerOf(slug, groupId);
  if (!r) return { error: "You're not on this card." };
  const card = await liveCard(r.club.id, groupId);
  if (!card || card.status !== "playing") return { error: "This round is already finished." };
  const check = groupReady(card.order, card.players);
  if (!check.ready)
    return { error: check.flagged ? "Some holes have two different scores. Agree on them first." : "Some holes have no score yet." };
  const members = card.players.filter((p) => p.memberId).map((p) => p.memberId!);
  const first = card.holes === 18 ? 1 : card.nine;
  const holes = Array.from({ length: card.holes }, (_, i) => first + i);
  const sql = db();
  await sql.begin(async (tx) => {
    const [g] = await tx`update play_groups set status = 'finished', finished_at = now() where id = ${groupId} and status = 'playing' returning id`;
    if (!g) return;
    for (const p of card.players) {
      if (!p.memberId) continue;
      const ok = holes.map((h) => p.holes[h]).filter((s) => s.state === "ok") as { strokes: number; putts: number | null }[];
      const scores = ok.map((s) => s.strokes);
      const putts = ok.every((s) => s.putts != null) ? ok.map((s) => s.putts!) : null;
      const marker = confirmerFor(p.memberId, members, r.member.id);
      const [round] = await tx`
        insert into rounds (club_id, member_id, tee_set_id, played_on, start_hole, holes, scores, putts, marker_id, booking_id, play_group_id, attested_at)
        values (${r.club.id}, ${p.memberId}, ${card.teeId}, ${card.playedOn}, ${first}, ${card.holes}, ${scores}, ${putts},
          ${marker}, ${card.bookingId}, ${groupId}, ${p.memberId === r.member.id ? tx`now()` : null})
        on conflict do nothing returning id`;
      if (round) await tx`update play_players set round_id = ${round.id} where id = ${p.id}`;
    }
  });
  revalidatePath(`/${slug}`, "layout");
  return { ok: true };
}

/** Leave a card (or, for the person who started it with no scores yet, drop it). */
export async function leaveGroup(slug: string, groupId: string): Promise<{ ok?: true }> {
  const r = await playerOf(slug, groupId);
  if (!r) return {};
  const sql = db();
  await sql.begin(async (tx) => {
    await tx`delete from play_players p using play_groups g where p.group_id = g.id and g.id = ${groupId}
      and g.status = 'playing' and p.member_id = ${r.member.id}`;
    // Nobody left who can score: the card is dropped.
    await tx`update play_groups set status = 'abandoned' where id = ${groupId} and status = 'playing'
      and not exists (select 1 from play_players where group_id = ${groupId} and member_id is not null)`;
  });
  revalidatePath(`/${slug}/golf`);
  return { ok: true };
}
