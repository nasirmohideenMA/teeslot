import Link from "next/link";
import { myBookings, requireMember } from "@/lib/data";
import { minutesUntil } from "@/lib/rules";
import { formatDate, formatTime } from "@/lib/time";

export default async function MyBookings({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const { club, member, now } = await requireMember(slug);
  const list = (await myBookings(club.id, member.id, now.date)).filter(
    (b) => minutesUntil(now, b.play_date, b.tee_time) > -240,
  );
  return (
    <div className="mx-auto max-w-lg">
      <h1 className="text-xl font-semibold">My bookings</h1>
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
                  <div className="text-sm text-neutral-600">{b.players.map((p) => p.name).join(", ")}</div>
                </div>
                <span className="text-neutral-400">›</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
