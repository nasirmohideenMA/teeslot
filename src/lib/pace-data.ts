import "server-only";
import { db } from "./db";
import { dayBookings, type Booking } from "./data";
import { livePositions, paceTargets, type LivePosition } from "./course-data";
import { paceOf, paceTarget, roundOrder, type Pace } from "./course";

const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

/** Today's scorecards on the app: where each group is by the holes it has scored. */
type CardRow = {
  id: string;
  booking_id: string | null;
  holes: 9 | 18;
  start_hole: number;
  status: "playing" | "finished" | "abandoned";
  started: string; // HH:MM, club time
  scored: number; // holes with a score for anyone in the group
  names: string[];
  member_ids: string[];
};

export type PaceGroup = {
  key: string;
  teeTime: string; // HH:MM
  startTee: string;
  holes: 9 | 18;
  names: string[];
  lead: string;
  pos: LivePosition | undefined;
  scored: number | null; // holes on the app scorecard, null = no card
  target: number; // minutes for this round
  hole: number | null; // the hole they are on, as best we know
  p: Pace;
};

/**
 * Every group on the course now, with its pace against the club's target. Where a group is comes from
 * a shared phone location (GPS) or, for groups not sharing, from the holes scored on the app card.
 */
export async function paceBoard(club: { id: string; timezone: string }, now: { date: string; minutes: number }) {
  const [bookings, positions, targets, cards] = await Promise.all([
    dayBookings(club.id, now.date),
    livePositions(club.id),
    paceTargets(club.id),
    db()`
      select g.id, g.booking_id, g.holes, g.start_hole, g.status,
             to_char(g.created_at at time zone ${club.timezone}, 'HH24:MI') as started,
             (select count(distinct s.hole)::int from play_scores s join play_players p on p.id = s.player_id where p.group_id = g.id) as scored,
             array(select coalesce(m.name, p.guest_name) from play_players p left join members m on m.id = p.member_id
                   where p.group_id = g.id order by p.position, p.id) as names,
             array(select p.member_id::text from play_players p where p.group_id = g.id and p.member_id is not null) as member_ids
      from play_groups g
      where g.club_id = ${club.id} and g.played_on = ${now.date} and g.status <> 'abandoned'
      order by g.created_at` as unknown as Promise<CardRow[]>,
  ]);
  const used = new Set<string>();
  const usedCards = new Set<string>();

  const cardFor = (b: Booking, ids: Set<string>) =>
    cards.find((c) => !usedCards.has(c.id) && c.booking_id === b.id) ??
    cards.find((c) => !usedCards.has(c.id) && !c.booking_id && c.member_ids.some((m) => ids.has(m)));

  const make = (o: {
    key: string;
    teeTime: string;
    startTee: string;
    holes: 9 | 18;
    names: string[];
    lead: string;
    ids: Set<string>;
    bookingId: string | null;
    card: CardRow | undefined;
  }): PaceGroup => {
    const pos = positions
      .filter((p) => (o.bookingId && p.booking_id === o.bookingId) || o.ids.has(p.member_id))
      .sort((a, c) => a.age_minutes - c.age_minutes)[0];
    if (pos) positions.filter((p) => o.ids.has(p.member_id) || (o.bookingId && p.booking_id === o.bookingId)).forEach((p) => used.add(p.member_id));
    const holes = o.card?.holes ?? o.holes;
    const target = paceTarget(targets, holes);
    const startHole = o.card?.start_hole ?? (parseInt(o.startTee, 10) || 1);
    const p = paceOf({
      teeMinutes: toMinutes(o.teeTime),
      nowMinutes: now.minutes,
      startHole,
      currentHole: pos?.hole ?? null,
      holesDone: o.card?.scored ?? null,
      holes,
      paceMinutes: target,
    });
    const hole = p.holesDone != null ? roundOrder(holes, startHole)[p.holesDone] ?? null : (pos?.hole ?? null);
    return { ...o, holes, pos, scored: o.card ? o.card.scored : null, target, hole, p };
  };

  const fromBookings = bookings.map((b) => {
    const ids = new Set(b.players.map((p) => p.member_id).filter((x): x is string => !!x));
    const card = cardFor(b, ids);
    if (card) usedCards.add(card.id);
    return {
      group: make({
        key: b.id,
        teeTime: b.tee_time,
        startTee: b.start_tee,
        holes: b.holes,
        names: b.players.map((x) => x.name),
        lead: b.booked_by_name,
        ids,
        bookingId: b.id,
        card,
      }),
      card,
    };
  });
  // Rounds on the app with no booking (walked on): timed from when the card was started.
  const walkOns = cards
    .filter((c) => !usedCards.has(c.id))
    .map((c) => ({
      group: make({
        key: c.id,
        teeTime: c.started,
        startTee: String(c.start_hole),
        holes: c.holes,
        names: c.names,
        lead: c.names[0] ?? "Group",
        ids: new Set(c.member_ids),
        bookingId: null,
        card: c,
      }),
      card: c,
    }));

  const groups = [...fromBookings, ...walkOns]
    .filter(({ group: g, card }) => {
      if (!g.p.started) return false;
      if (card && (card.status === "finished" || card.scored >= card.holes)) return false;
      // Out on the course: sending a position, scoring on the app, or within the round's time plus half an hour.
      return !!g.pos || card?.status === "playing" || g.p.minutesOnCourse <= g.target + 30;
    })
    .map(({ group }) => group)
    .sort((a, b) => a.teeTime.localeCompare(b.teeTime));

  return {
    groups,
    behind: groups.filter((g) => g.p.slow),
    later: bookings.filter((b) => toMinutes(b.tee_time) > now.minutes).length,
    others: positions.filter((p) => !used.has(p.member_id)),
    targets,
  };
}

/** When a round on the app started, in club minutes: the booking's tee time, or when the card was started. */
export async function roundStartMinutes(club: { id: string; timezone: string }, groupId: string): Promise<number | null> {
  const [r] = await db()`
    select coalesce(to_char(b.tee_time, 'HH24:MI'), to_char(g.created_at at time zone ${club.timezone}, 'HH24:MI')) as start
    from play_groups g left join bookings b on b.id = g.booking_id
    where g.id = ${groupId} and g.club_id = ${club.id}`;
  return r?.start ? toMinutes(r.start as string) : null;
}
