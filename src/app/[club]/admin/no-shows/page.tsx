import Link from "next/link";
import { requireMember } from "@/lib/data";
import { db } from "@/lib/db";
import { addDays } from "@/lib/rules";
import { formatDate, formatTime } from "@/lib/time";

/** Members marked as no-shows in the last 90 days. Nobody is blocked; this is for the secretary to follow up. */
export default async function NoShows({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const { club, now } = await requireMember(slug, ["admin"]);
  const since = addDays(now.date, -90);
  const rows = await db()`
    select m.id, m.name, m.phone, count(*)::int as n,
           json_agg(json_build_object('date', to_char(b.play_date, 'YYYY-MM-DD'), 'time', to_char(b.tee_time, 'HH24:MI'))
             order by b.play_date desc, b.tee_time desc) as dates
    from booking_players p join bookings b on b.id = p.booking_id join members m on m.id = p.member_id
    where b.club_id = ${club.id} and p.no_show_at is not null and b.play_date >= ${since}
    group by m.id order by n desc, m.name`;
  return (
    <div className="mx-auto max-w-2xl">
      <Link href={`/${slug}/admin`} className="text-sm text-neutral-600">← Club settings</Link>
      <h1 className="mt-2 text-xl font-semibold">No-shows</h1>
      <p className="mt-1 text-sm text-neutral-600">
        Members marked as no-show on the tee sheet since {formatDate(since)} (last 90 days). Each got a WhatsApp warning. Nobody is blocked from booking.
      </p>
      {rows.length === 0 ? (
        <p className="mt-4 text-neutral-600">No no-shows in the last 90 days.</p>
      ) : (
        <ul className="card mt-4 divide-y divide-neutral-100">
          {rows.map((r) => (
            <li key={r.id} className="flex items-start justify-between gap-3 p-3 text-sm">
              <div>
                <div className="font-medium">{r.name}</div>
                <div className="text-neutral-500">
                  {(r.dates as { date: string; time: string }[]).map((d) => `${formatDate(d.date)} ${formatTime(d.time)}`).join(" · ")}
                </div>
              </div>
              <div className="text-right">
                <div className="text-lg font-semibold">{r.n}</div>
                <a className="text-xs text-brand underline" href={`tel:${r.phone}`}>{r.phone}</a>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
