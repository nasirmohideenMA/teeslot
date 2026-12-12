"use server";

import { revalidatePath } from "next/cache";
import { db } from "./db";
import { requireMember } from "./data";
import { checkJoin } from "./games";
import { getGame } from "./games-data";
import { notify } from "./notify";
import { formatDate, formatTime } from "./time";
import { siteUrl } from "./url";
import type { FormState } from "./actions";

/** A member posts that they are looking for a game. */
export async function postGame(slug: string, _: FormState, form: FormData): Promise<FormState> {
  const { club, member, now } = await requireMember(slug);
  const date = String(form.get("date") ?? "");
  const from = String(form.get("from") ?? "");
  const to = String(form.get("to") ?? "");
  const holes = Number(form.get("holes")) === 9 ? 9 : 18;
  const note = String(form.get("note") ?? "").trim().slice(0, 200) || null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < now.date) return { error: "Choose a day from today on." };
  if (!/^\d{2}:\d{2}$/.test(from) || !/^\d{2}:\d{2}$/.test(to)) return { error: "Choose the earliest and latest time you can play." };
  if (to < from) return { error: "The latest time must be after the earliest time." };
  const [open] = await db()`select count(*)::int as n from game_posts where member_id = ${member.id} and status = 'open' and play_date >= ${now.date}`;
  if (open.n >= 5) return { error: "You already have 5 open games. Close one first." };
  await db().begin(async (tx) => {
    const [g] = await tx`insert into game_posts (club_id, member_id, play_date, from_time, to_time, holes, note)
      values (${club.id}, ${member.id}, ${date}, ${from}, ${to}, ${holes}, ${note}) returning id`;
    await tx`insert into game_post_players (post_id, club_id, member_id) values (${g.id}, ${club.id}, ${member.id})`;
  });
  revalidatePath(`/${slug}/games`);
  return { ok: "Posted. Members who join will show here, and you'll get a WhatsApp." };
}

export async function joinGame(slug: string, postId: string): Promise<FormState> {
  const { club, member, now } = await requireMember(slug);
  const g = await getGame(club.id, postId);
  if (!g) return { error: "Game not found." };
  const err = checkJoin({
    players: g.players.length,
    maxPlayers: club.rules.maxPlayers,
    alreadyIn: g.players.some((p) => p.id === member.id),
    date: g.play_date,
    today: now.date,
    status: g.status,
  });
  if (err) return { error: err };
  const full = await db().begin(async (tx) => {
    await tx`select id from game_posts where id = ${g.id} for update`;
    const [{ n }] = await tx`select count(*)::int as n from game_post_players where post_id = ${g.id}`;
    if (n >= club.rules.maxPlayers) return null;
    await tx`insert into game_post_players (post_id, club_id, member_id) values (${g.id}, ${club.id}, ${member.id}) on conflict do nothing`;
    return n + 1 >= club.rules.maxPlayers;
  });
  if (full === null) return { error: "This game is full." };
  const when = `${formatDate(g.play_date, "long")}, ${formatTime(g.from_time)} to ${formatTime(g.to_time)}`;
  const link = `${await siteUrl()}/${slug}/games`;
  if (full) {
    await notify(
      [...g.players.map((p) => p.id), member.id].map((id) => ({
        clubId: club.id,
        memberId: id,
        kind: "game_full",
        body: `${club.name}: your game on ${when} is full (${[...g.players.map((p) => p.name), member.name].join(", ")}). Book the tee time here: ${link}`,
      })),
    );
  } else {
    await notify({
      clubId: club.id,
      memberId: g.member_id,
      kind: "game_joined",
      body: `${club.name}: ${member.name} joined your game on ${when}. ${g.players.length + 1} of ${club.rules.maxPlayers} players. ${link}`,
    });
  }
  revalidatePath(`/${slug}/games`);
  return { ok: full ? "You're in, and the game is full. Book the tee time below." : "You're in." };
}

/** Leave a game. If the member who posted it leaves, the game is closed. */
export async function leaveGame(slug: string, postId: string): Promise<FormState> {
  const { club, member } = await requireMember(slug);
  const g = await getGame(club.id, postId);
  if (!g || !g.players.some((p) => p.id === member.id)) return { error: "You are not in this game." };
  if (g.member_id === member.id) {
    await db()`update game_posts set status = 'closed' where id = ${g.id}`;
    const others = g.players.filter((p) => p.id !== member.id);
    await notify(
      others.map((p) => ({
        clubId: club.id,
        memberId: p.id,
        kind: "game_closed",
        body: `${club.name}: ${member.name} has called off the game on ${formatDate(g.play_date, "long")}.`,
      })),
    );
  } else {
    await db()`delete from game_post_players where post_id = ${g.id} and member_id = ${member.id}`;
    await notify({
      clubId: club.id,
      memberId: g.member_id,
      kind: "game_left",
      body: `${club.name}: ${member.name} can no longer play in your game on ${formatDate(g.play_date, "long")}.`,
    });
  }
  revalidatePath(`/${slug}/games`);
  return { ok: g.member_id === member.id ? "Game closed." : "You have left the game." };
}
