import "server-only";
import type postgres from "postgres";
import { db } from "./db";
import { DEFAULT_POINTS, pointsFor, type ResultLine } from "./leagues";

type Sql = postgres.Sql | postgres.TransactionSql;

export type Season = { id: string; name: string; starts_on: string; ends_on: string; points: number[] };

export async function seasons(clubId: string): Promise<Season[]> {
  return (await db()`
    select id, name, to_char(starts_on, 'YYYY-MM-DD') as starts_on, to_char(ends_on, 'YYYY-MM-DD') as ends_on, points
    from league_seasons where club_id = ${clubId} order by starts_on desc`) as unknown as Season[];
}

/** The season a date falls in (the latest-starting one if seasons overlap). */
export async function seasonOn(clubId: string, date: string, sql: Sql = db()): Promise<Season | null> {
  const [s] = await sql`
    select id, name, to_char(starts_on, 'YYYY-MM-DD') as starts_on, to_char(ends_on, 'YYYY-MM-DD') as ends_on, points
    from league_seasons where club_id = ${clubId} and ${date} between starts_on and ends_on
    order by starts_on desc limit 1`;
  return (s as unknown as Season) ?? null;
}

export async function resultsBetween(clubId: string, from: string, to: string): Promise<ResultLine[]> {
  return (await db()`
    select r.member_id, coalesce(m.name, r.player_name) as name, r.event_name, to_char(r.played_on, 'YYYY-MM-DD') as played_on,
           r.position, r.points
    from league_results r left join members m on m.id = r.member_id
    where r.club_id = ${clubId} and r.played_on between ${from} and ${to}
    order by r.played_on desc, r.event_name, r.position`) as unknown as ResultLine[];
}

export type LeagueRow = { memberId: string; position: number; points?: number | null };

/**
 * Add or replace the results of one event (e.g. a monthly medal) in the order of merit.
 * Points left out are taken from the scale of the season the date falls in.
 * For use by the results screen and by the tournaments module once a competition is finished.
 */
export async function addLeagueResults(clubId: string, eventName: string, date: string, rows: LeagueRow[], createdBy?: string) {
  const name = eventName.trim();
  if (!name || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Event name and date are needed.");
  return db().begin(async (tx) => {
    const season = await seasonOn(clubId, date, tx);
    const scale = season?.points ?? DEFAULT_POINTS;
    const ids = [...new Set(rows.map((r) => r.memberId))];
    if (ids.length !== rows.length) throw new Error("A player is listed twice.");
    if (ids.length) {
      const found = await tx`select id from members where club_id = ${clubId} and id in ${tx(ids)}`;
      if (found.length !== ids.length) throw new Error("A player is not a member of this club.");
    }
    for (const r of rows) {
      if (!Number.isInteger(r.position) || r.position < 1) throw new Error("Positions are whole numbers from 1.");
      const points = r.points ?? pointsFor(r.position, scale);
      await tx`
        insert into league_results (club_id, event_name, played_on, member_id, position, points, created_by)
        values (${clubId}, ${name}, ${date}, ${r.memberId}, ${r.position}, ${points}, ${createdBy ?? null})
        on conflict (club_id, event_name, played_on, member_id)
        do update set position = excluded.position, points = excluded.points`;
    }
    return rows.length;
  });
}

export type Match = {
  id: string;
  played_on: string;
  opponent: string;
  venue: string;
  home_away: "home" | "away";
  result: "won" | "lost" | "halved" | "pending";
  our_points: number;
  their_points: number;
  notes: string | null;
  games: { game_no: number; players: string[]; opponents: string; result: string; score: string | null }[];
};

export async function matchesBetween(clubId: string, from: string, to: string): Promise<Match[]> {
  return (await db()`
    select x.id, to_char(x.played_on, 'YYYY-MM-DD') as played_on, x.opponent, x.venue, x.home_away, x.result,
           x.our_points::float8 as our_points, x.their_points::float8 as their_points, x.notes,
           coalesce((select json_agg(json_build_object(
               'game_no', g.game_no, 'opponents', g.opponents, 'result', g.result, 'score', g.score,
               'players', (select coalesce(json_agg(m.name order by m.name), '[]') from members m where m.id = any(g.our_players))
             ) order by g.game_no) from interclub_games g where g.match_id = x.id), '[]') as games
    from interclub_matches x
    where x.club_id = ${clubId} and x.played_on between ${from} and ${to}
    order by x.played_on desc`) as unknown as Match[];
}
