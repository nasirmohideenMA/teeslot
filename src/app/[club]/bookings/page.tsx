import Link from "next/link";
import { myBookings, requireMember } from "@/lib/data";
import { minutesUntil } from "@/lib/rules";
import { formatDate, formatTime } from "@/lib/time";
import { db } from "@/lib/db";

export default async function MyBookings({
  params,
  searchParams,
}: {
  params: Promise<{ club: string }>;
  searchParams: Promise<{ dropped?: string }>;
}) {
  const slug = (await params).club;
  const dropped = (await searchParams).dropped === "1";
  const { club, member, now } = await requireMember(slug);
  const list = (await myBookings(club.id, member.id, now.date)).filter(
    (b) => minutesUntil(now, b.play_date, b.tee_time) > -240,
  );
  const waits = await db()`
    select id, to_char(play_date, 'YYYY-MM-DD') as date, to_char(tee_time, 'HH24:MI') as time, start_tee as tee, status
    from waitlist where club_id = ${club.id} and member_id = ${member.id} and play_date >= ${now.date}
      and (status = 'waiting' or (status = 'offered' and offer_until > now()))
    order by play_date, tee_time`;
  return (
    <div className="mx-auto max-w-lg">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">My bookings</h1>
        <Link href={`/${slug}/groups`} className="btn-quiet">My groups</Link>
      </div>
      {dropped && (
        <p className="mt-3 rounded-lg bg-green-50 p-3 text-green-800">You&apos;ve dropped out. The member who booked has been told.</p>
      )}
      {list.length === 0 ? (
        <p className="mt-4 text-neutral-600">
          No upcoming bookings. <Link href={`/${slug}`} className="text-brand underline">Book a tee time</Link>
        </p>
      ) : (
        <ul className="mt-4 space-y-2">
          {list.map((b) => (
            <li key={b.id}>
              <Link href={`/${slug}/bookings/${b.id}`} className="card flex items-center justify-between p-4">
                <div>
                  <div className="text-sm text-neutral-500">{formatDate(b.play_date, "long")}</div>
                  <div className="text-lg font-semibold">{formatTime(b.tee_time)} · Hole {b.start_tee}</div>
                  <div className="text-xs text-neutral-500">
                    {b.holes} holes{b.booked_by !== member.id ? ` · booked by ${b.booked_by_name}` : ""}
                  </div>
                  <div className="text-sm text-neutral-600">{b.players.map((p) => p.name).join(", ")}</div>
                </div>
                <span className="text-neutral-400">›</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {waits.length > 0 && (
        <>
          <h2 className="mt-6 font-semibold">Waitlists</h2>
          <ul className="mt-2 space-y-2">
            {waits.map((w) => (
              <li key={w.id}>
                <Link href={`/${slug}/slot?date=${w.date}&time=${w.time}&tee=${w.tee}`} className="card flex items-center justify-between p-4">
                  <div>
                    <div className="text-sm text-neutral-500">{formatDate(w.date, "long")}</div>
                    <div className="font-semibold">{formatTime(w.time)} · Hole {w.tee}</div>
                    <div className={`text-sm ${w.status === "offered" ? "text-green-700" : "text-neutral-600"}`}>
                      {w.status === "offered" ? "A spot is held for you. Tap to take it." : "On the waitlist"}
                    </div>
                  </div>
                  <span className="text-neutral-400">›</span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
