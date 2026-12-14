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
  type Row = { id: string; name: string; phone: string; n: number; dates: { date: string; time: string }[] };
  const all = rows as unknown as Row[];
  // Repeat no-shows are the ones to follow up, so they come first; one-offs wait in a folded list.
  const repeat = all.filter((r) => r.n > 1);
  const once = all.filter((r) => r.n === 1);
  const total = all.reduce((n, r) => n + r.n, 0);

  return (
    <div className="mx-auto max-w-2xl">
      <Link href={`/${slug}/admin`} className="inline-flex min-h-11 items-center text-sm text-muted">← Club settings</Link>
      <h1 className="mt-2">No-shows</h1>
      <p className="muted mt-1">Last 90 days, since {formatDate(since)}. Nobody is blocked.</p>
      {all.length === 0 ? (
        <p className="card mt-5 p-5 text-neutral-600">No no-shows in the last 90 days.</p>
      ) : (
        <>
          <dl className="card mt-5 grid grid-cols-3 divide-x divide-line">
            <Stat label="No-shows" value={total} />
            <Stat label="Members" value={all.length} />
            <Stat label="Repeat" value={repeat.length} strong={repeat.length > 0} />
          </dl>

          {repeat.length > 0 && (
            <section>
              <h2 className="section-title">More than once · {repeat.length}</h2>
              <div className="list">
                {repeat.map((r) => (
                  <NoShowRow key={r.id} r={r} />
                ))}
              </div>
            </section>
          )}

          {once.length > 0 && (
            <details className="fold card mt-6 px-4">
              <summary>
                <span>
                  Once <span className="font-normal text-muted">· {once.length} members</span>
                </span>
              </summary>
              <div className="-mx-4 divide-y divide-line border-t border-line">
                {once.map((r) => (
                  <NoShowRow key={r.id} r={r} />
                ))}
              </div>
            </details>
          )}
        </>
      )}
    </div>
  );
}

function Stat({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  return (
    <div className="px-4 py-3">
      <dt className="text-xs font-medium text-muted">{label}</dt>
      <dd className={`mt-0.5 text-xl font-semibold tabular-nums ${strong ? "text-red-700" : ""}`}>{value}</dd>
    </div>
  );
}

/** One member: name, latest no-show and how many; tap to see every date. */
function NoShowRow({ r }: { r: { name: string; phone: string; n: number; dates: { date: string; time: string }[] } }) {
  const [last, ...rest] = r.dates;
  return (
    <details className="group">
      <summary className="row cursor-pointer list-none hover:bg-neutral-50 [&::-webkit-details-marker]:hidden">
        <span
          className={`flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold tabular-nums ${
            r.n > 1 ? "bg-red-50 text-red-700" : "bg-neutral-100 text-neutral-600"
          }`}
          aria-label={`${r.n} no-shows`}
        >
          {r.n}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{r.name}</span>
          <span className="block truncate text-sm text-muted">
            Last {formatDate(last.date)}, {formatTime(last.time)}
          </span>
        </span>
        <a href={`tel:${r.phone}`} className="btn-quiet min-h-10 px-3">Call</a>
      </summary>
      {rest.length > 0 && (
        <ul className="bg-neutral-50 px-4 py-2 pl-16 text-sm text-neutral-600">
          {rest.map((d) => (
            <li key={d.date + d.time} className="py-1">
              {formatDate(d.date)}, {formatTime(d.time)}
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
