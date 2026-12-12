import "server-only";
import { db } from "./db";
import type { Club } from "./data";
import { allAccounts } from "./ledger";
import { addDays } from "./rules";

export type Glance = {
  todayBookings: number;
  todayPlayers: number;
  weekBookings: number;
  overdue: number;
  owing: number; // paise owed to the club, incl. GST
  coming: { kind: "competition" | "event"; id: string; title: string; date: string }[];
};

/** Club at a glance, for the committee: a few numbers and what is coming up. View only. */
export async function clubGlance(club: Club, today: string): Promise<Glance> {
  const sql = db();
  const weekEnd = addDays(today, 6);
  const [[day], [week], accounts, coming] = await Promise.all([
    sql`select count(distinct b.id)::int as bookings, count(p.id)::int as players
        from bookings b left join booking_players p on p.booking_id = b.id and p.no_show_at is null
        where b.club_id = ${club.id} and b.play_date = ${today} and b.status <> 'cancelled'`,
    sql`select count(*)::int as n from bookings
        where club_id = ${club.id} and play_date between ${today} and ${weekEnd} and status <> 'cancelled'`,
    allAccounts(club, today),
    sql`(select 'competition' as kind, id, name as title, to_char(play_date, 'YYYY-MM-DD') as date from competitions
         where club_id = ${club.id} and play_date >= ${today} and results_published_at is null)
        union all
        (select 'event', id, title, to_char(event_date, 'YYYY-MM-DD') from events
         where club_id = ${club.id} and event_date >= ${today} and status = 'open')
        order by date, title limit 4`,
  ]);
  const live = accounts.filter((a) => a.active);
  return {
    todayBookings: day.bookings,
    todayPlayers: day.players,
    weekBookings: week.n,
    overdue: live.filter((a) => a.status.overdueDues > 0).length,
    owing: live.reduce((n, a) => n + Math.max(0, a.status.balance), 0),
    coming: coming as unknown as Glance["coming"],
  };
}
