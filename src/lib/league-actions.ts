"use server";

import { revalidatePath } from "next/cache";
import { db } from "./db";
import { requirePermission } from "./data";
import { addLeagueResults, type LeagueRow } from "./league-data";
import { matchResult, parseScale, type GameResult } from "./leagues";
import type { FormState } from "./actions";

const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);

export async function saveSeason(slug: string, _: FormState, form: FormData): Promise<FormState> {
  const { club } = await requirePermission(slug, "tournaments");
  const name = String(form.get("name") ?? "").trim();
  const from = String(form.get("from") ?? "");
  const to = String(form.get("to") ?? "");
  const scale = parseScale(String(form.get("points") ?? ""));
  if (!name) return { error: "Give the season a name, e.g. 2026-27." };
  if (!isDate(from) || !isDate(to) || to < from) return { error: "Choose the first and last day of the season." };
  if (!scale) return { error: "Points need whole numbers, 1st place first, e.g. 100, 80, 65." };
  await db()`
    insert into league_seasons (club_id, name, starts_on, ends_on, points) values (${club.id}, ${name}, ${from}, ${to}, ${scale})
    on conflict (club_id, name) do update set starts_on = excluded.starts_on, ends_on = excluded.ends_on, points = excluded.points`;
  revalidatePath(`/${slug}/leagues`, "layout");
  return { ok: `Season ${name} saved.` };
}

/** Results screen: event name, date and one row per player (member, position, optional points). */
export async function enterResults(slug: string, _: FormState, form: FormData): Promise<FormState> {
  const { club, member } = await requirePermission(slug, "tournaments");
  const event = String(form.get("event") ?? "").trim();
  const date = String(form.get("date") ?? "");
  if (!event) return { error: "Enter the event name, e.g. December Monthly Medal." };
  if (!isDate(date)) return { error: "Choose the date it was played." };
  const ids = form.getAll("memberId").map(String);
  const positions = form.getAll("position").map(String);
  const points = form.getAll("points").map(String);
  const rows: LeagueRow[] = [];
  for (const [i, id] of ids.entries()) {
    if (!id) continue;
    const position = Number(positions[i]);
    if (!Number.isInteger(position) || position < 1) return { error: `Row ${i + 1}: enter the finishing position.` };
    const p = points[i]?.trim();
    if (p && !(Number.isInteger(Number(p)) && Number(p) >= 0)) return { error: `Row ${i + 1}: points must be a whole number.` };
    rows.push({ memberId: id, position, points: p ? Number(p) : null });
  }
  if (!rows.length) return { error: "Add at least one player." };
  try {
    await addLeagueResults(club.id, event, date, rows, member.id);
  } catch (e) {
    return { error: (e as Error).message };
  }
  revalidatePath(`/${slug}/leagues`, "layout");
  return { ok: `${rows.length} results saved for ${event}.` };
}

export async function deleteResults(slug: string, event: string, date: string) {
  const { club } = await requirePermission(slug, "tournaments");
  await db()`delete from league_results where club_id = ${club.id} and event_name = ${event} and played_on = ${date}`;
  revalidatePath(`/${slug}/leagues`, "layout");
}

export async function saveMatch(slug: string, _: FormState, form: FormData): Promise<FormState> {
  const { club, member } = await requirePermission(slug, "tournaments");
  const str = (k: string) => String(form.get(k) ?? "").trim();
  const date = str("date");
  const opponent = str("opponent");
  if (!isDate(date)) return { error: "Choose the date of the match." };
  if (!opponent) return { error: "Enter the club you played." };
  const p1 = form.getAll("p1").map(String);
  const p2 = form.getAll("p2").map(String);
  const opp = form.getAll("opp").map(String);
  const res = form.getAll("result").map(String);
  const score = form.getAll("score").map(String);
  const games: { players: string[]; opponents: string; result: GameResult; score: string | null }[] = [];
  for (let i = 0; i < res.length; i++) {
    const players = [p1[i], p2[i]].filter(Boolean);
    if (!players.length && !opp[i]?.trim()) continue;
    if (!players.length) return { error: `Game ${i + 1}: choose our player.` };
    if (!["won", "lost", "halved"].includes(res[i])) return { error: `Game ${i + 1}: choose won, lost or halved.` };
    games.push({ players: [...new Set(players)], opponents: opp[i]?.trim() ?? "", result: res[i] as GameResult, score: score[i]?.trim() || null });
  }
  const ids = [...new Set(games.flatMap((g) => g.players))];
  if (ids.length) {
    const found = await db()`select id from members where club_id = ${club.id} and id in ${db()(ids)}`;
    if (found.length !== ids.length) return { error: "A player is not a member of this club." };
  }
  const total = matchResult(games);
  await db().begin(async (tx) => {
    const [m] = await tx`
      insert into interclub_matches (club_id, played_on, opponent, venue, home_away, result, our_points, their_points, notes, created_by)
      values (${club.id}, ${date}, ${opponent}, ${str("venue")}, ${str("homeAway") === "away" ? "away" : "home"}, ${total.result},
              ${total.ours}, ${total.theirs}, ${str("notes") || null}, ${member.id})
      returning id`;
    for (const [i, g] of games.entries())
      await tx`insert into interclub_games (club_id, match_id, game_no, our_players, opponents, result, score)
        values (${club.id}, ${m.id}, ${i + 1}, ${g.players}, ${g.opponents}, ${g.result}, ${g.score})`;
  });
  revalidatePath(`/${slug}/leagues`, "layout");
  return { ok: `Match against ${opponent} saved: ${total.result === "pending" ? "no games entered" : `${total.result} ${total.ours}–${total.theirs}`}.` };
}

export async function deleteMatch(slug: string, id: string) {
  const { club } = await requirePermission(slug, "tournaments");
  await db()`delete from interclub_matches where id = ${id} and club_id = ${club.id}`;
  revalidatePath(`/${slug}/leagues`, "layout");
}
