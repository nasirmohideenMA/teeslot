import "server-only";
import { db } from "./db";
import { teeMap } from "./scores";
import type { TeeSet } from "./handicap";
import {
  competitors,
  indexOf,
  type Card,
  type Competitor,
  type Division,
  type Format,
  type Match,
  type PrizeKind,
  type Scoring,
} from "./tournament";

export type Competition = {
  id: string;
  club_id: string;
  name: string;
  play_date: string;
  format: Format;
  scoring: Scoring;
  tee_set_id: string | null;
  allowance: number;
  team_allowances: number[];
  team_size: number;
  group_size: number;
  max_field: number | null;
  entry_fee: number;
  visitor_fee: number;
  open: boolean;
  entries_open: boolean;
  start_time: string;
  interval_min: number;
  shotgun: boolean;
  start_tee: string;
  divisions: Division[];
  main_prize_first: "gross" | "net";
  seeding: "handicap" | "random";
  sponsor_name: string | null;
  has_logo: boolean;
  notes: string | null;
  block_id: string | null;
  draw_published: boolean;
  results_published: boolean;
  entered: number;
  waiting: number;
  paper_results: PaperSection[] | null;
};

/** Results typed from the club's own sheet: no hole-by-hole scores, so no leaderboard is worked out. */
export type PaperSection = {
  title: string;
  award?: string; // heading of the last column, e.g. "Points" or "Ball sleeves"
  rows: {
    place: number | string; // "T3" for a tie, "WD" for a withdrawal
    name: string;
    member_id?: string | null;
    hcp?: number | null;
    gross?: number | null;
    net?: number | null;
    points?: number | null;
    note?: string | null; // e.g. "Back nine 22" for a tie
    award?: number | string | null;
  }[];
};

export type Entry = {
  id: string;
  member_id: string | null;
  name: string;
  phone: string | null;
  home_club: string | null;
  visitor: boolean;
  lady: boolean;
  declared_index: number | null;
  index_override: number | null;
  hcp_confirmed: boolean;
  status: "entered" | "waitlist" | "withdrawn";
  charge_id: string | null;
  paid: boolean;
  paid_method: string | null;
  group_no: number | null;
  team_no: number | null;
  round_id: string | null;
  card_confirmed_by: string | null;
  card_confirmed_name: string | null;
};

export type Group = { id: string; group_no: number; tee_time: string; start_hole: number; scorer_id: string | null };
export type Prize = { id: string; kind: PrizeKind; division: string | null; place: number; hole: number | null; winner_entry_id: string | null };

const compSelect = (where: ReturnType<ReturnType<typeof db>>, sql = db()) => sql`
  select c.id, c.club_id, c.name, to_char(c.play_date, 'YYYY-MM-DD') as play_date, c.format, c.scoring, c.tee_set_id,
         c.allowance::float8 as allowance, c.team_allowances, c.team_size, c.group_size, c.max_field, c.entry_fee,
         c.visitor_fee, c.open, c.entries_open, to_char(c.start_time, 'HH24:MI') as start_time, c.interval_min, c.shotgun,
         c.start_tee, c.divisions, c.main_prize_first, c.seeding, c.sponsor_name, c.sponsor_logo is not null as has_logo,
         c.notes, c.block_id, c.draw_published_at is not null as draw_published,
         c.results_published_at is not null as results_published, c.paper_results,
         (select count(*)::int from comp_entries e where e.competition_id = c.id and e.status = 'entered') as entered,
         (select count(*)::int from comp_entries e where e.competition_id = c.id and e.status = 'waitlist') as waiting
  from competitions c where ${where}
  order by c.play_date, c.created_at`;

/** The club's most recent competition with results typed from its sheet, for the Club screen's results card. */
export async function latestPaperResults(clubId: string): Promise<{ id: string; name: string; play_date: string; sections: PaperSection[] } | null> {
  const [r] = await db()`
    select id, name, to_char(play_date, 'YYYY-MM-DD') as play_date, paper_results as sections
    from competitions
    where club_id = ${clubId} and results_published_at is not null and paper_results is not null
    order by play_date desc, created_at desc limit 1`;
  return (r as never) ?? null;
}

export async function listCompetitions(clubId: string): Promise<Competition[]> {
  return (await compSelect(db()`c.club_id = ${clubId}`)) as unknown as Competition[];
}

/** sql: reuse the caller's connection (server actions don't share one per request). */
export async function getCompetition(clubId: string, id: string, sql = db()): Promise<Competition | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [c] = await compSelect(sql`c.club_id = ${clubId} and c.id = ${id}`, sql);
  return (c as unknown as Competition) ?? null;
}

export async function compEntries(compId: string, all = false): Promise<Entry[]> {
  return (await db()`
    select e.id, e.member_id, coalesce(m.name, e.name) as name, coalesce(m.phone, e.phone) as phone, e.home_club,
           e.member_id is null as visitor, coalesce(m.lady, false) as lady, e.declared_index::float8 as declared_index, e.index_override::float8 as index_override,
           e.hcp_confirmed, e.status, e.charge_id, e.paid, e.paid_method, e.group_no, e.team_no, e.round_id,
           e.card_confirmed_by, k.name as card_confirmed_name
    from comp_entries e left join members m on m.id = e.member_id left join members k on k.id = e.card_confirmed_by
    where e.competition_id = ${compId} ${all ? db()`` : db()`and e.status <> 'withdrawn'`}
    order by e.status, e.created_at`) as unknown as Entry[];
}

export async function compGroups(compId: string): Promise<Group[]> {
  return (await db()`
    select id, group_no, to_char(tee_time, 'HH24:MI') as tee_time, start_hole, scorer_id
    from comp_groups where competition_id = ${compId} order by group_no`) as unknown as Group[];
}

export async function compCards(compId: string): Promise<Map<string, Card>> {
  const rows = await db()`select entry_id, hole, strokes from comp_scores where competition_id = ${compId}`;
  const out = new Map<string, Card>();
  for (const r of rows) {
    const card = out.get(r.entry_id) ?? Array(18).fill(null);
    card[r.hole - 1] = r.strokes;
    out.set(r.entry_id, card);
  }
  return out;
}

export async function compPrizes(compId: string): Promise<Prize[]> {
  return (await db()`
    select id, kind, division, place, hole, winner_entry_id from comp_prizes where competition_id = ${compId}
    order by case kind when 'gross' then 1 when 'net' then 2 when 'nearest_pin' then 3 else 4 end, division nulls first, place, hole`) as unknown as Prize[];
}

export async function compMatches(compId: string): Promise<(Match & { id: string })[]> {
  return (await db()`
    select id, round, slot, a_entry_id as a, b_entry_id as b, winner_entry_id as winner, result
    from comp_matches where competition_id = ${compId} order by round, slot`) as unknown as (Match & { id: string })[];
}

/** Everything a leaderboard needs: the tees, the competitors (players or teams) with their cards. */
export async function compBoard(c: Competition): Promise<{ tee: TeeSet | null; field: Competitor[]; entries: Entry[] }> {
  const [tees, entries, cards] = await Promise.all([teeMap(c.club_id), compEntries(c.id), compCards(c.id)]);
  const tee = c.tee_set_id ? (tees.get(c.tee_set_id) ?? null) : null;
  const playing = entries.filter((e) => e.status === "entered");
  if (!tee) return { tee, field: [], entries };
  const field = competitors(
    c,
    tee,
    playing.map((e) => ({ id: e.id, name: e.name, index: indexOf(e), team_no: e.team_no, lady: e.lady })),
    cards,
  );
  return { tee, field, entries };
}

/** The club's big-screen leaderboard key, made the first time it is asked for. */
export async function tvKey(clubId: string): Promise<string> {
  const [r] = await db()`
    insert into tv_keys (club_id, key) values (${clubId}, ${newKey()})
    on conflict (club_id) do update set club_id = excluded.club_id
    returning key`;
  return r.key as string;
}

export function newKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function memberEntry(compId: string, memberId: string) {
  const [e] = await db()`
    select id, status, group_no, team_no from comp_entries
    where competition_id = ${compId} and member_id = ${memberId} and status <> 'withdrawn'`;
  return (e as { id: string; status: Entry["status"]; group_no: number | null; team_no: number | null } | undefined) ?? null;
}

export const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN")}`;
