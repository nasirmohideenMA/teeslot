import Icon from "@/components/ui/Icon";
import Link from "@/components/ui/Link";
import { notFound } from "next/navigation";
import { dayBlocks, dayBookings, requireMember } from "@/lib/data";
import { getGame } from "@/lib/games-data";
import { freeTimesInWindow } from "@/lib/games";
import { blockFor, bookableDates, minutesUntil, slotTimes } from "@/lib/rules";
import { formatDate, formatTime } from "@/lib/time";

/** Free tee times inside a full game's window, each a link into the booking form with the group filled in. */
export default async function BookGame({ params }: { params: Promise<{ club: string; id: string }> }) {
  const { club: slug, id } = await params;
  const { club, member, now } = await requireMember(slug);
  const g = await getGame(club.id, id);
  if (!g || !g.players.some((p) => p.id === member.id)) notFound();
  const open = bookableDates(club.rules, now, member.category).includes(g.play_date);
  const [bookings, blocks] = await Promise.all([dayBookings(club.id, g.play_date), dayBlocks(club.id, g.play_date)]);
  const others = g.players.filter((p) => p.id !== member.id).map((p) => p.id).join(",");
  const slots = club.rules.startTees.map((tee) => ({
    tee,
    times: freeTimesInWindow(
      slotTimes(club.rules, g.play_date),
      g.from_time,
      g.to_time,
      (t) => minutesUntil(now, g.play_date, t) <= 0 || !!blockFor(blocks, t, tee) || bookings.some((b) => b.tee_time === t && b.start_tee === tee),
    ),
  }));

  return (
    <div className="mx-auto max-w-lg">
      <Link href={`/${slug}/games`} className="-ml-1 inline-flex min-h-11 items-center gap-1 text-sm text-muted hover:text-ink"><Icon name="back" className="size-4" />Find a game</Link>
      <h1 className="mt-2">Book your game</h1>
      <p className="text-sm text-muted">
        {formatDate(g.play_date, "long")}, {formatTime(g.from_time)} to {formatTime(g.to_time)} · {g.players.map((p) => p.name).join(", ")}
      </p>
      {!open ? (
        <p className="card mt-4 p-4 text-muted">
          Booking for this day is not open yet (you can book {club.rules.windowDays} days ahead). Come back closer to the day.
        </p>
      ) : (
        slots.map((s) => (
          <section key={s.tee} className="mt-4">
            {club.rules.startTees.length > 1 && <h2 className="font-medium">Hole {s.tee} start</h2>}
            {s.times.length ? (
              <ul className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4">
                {s.times.map((t) => (
                  <li key={t}>
                    <Link
                      href={`/${slug}/book?date=${g.play_date}&time=${t}&tee=${s.tee}&with=${others}`}
                      className="block rounded-lg border border-line bg-white p-2 text-center hover:border-brand"
                    >
                      <div className="font-medium">{formatTime(t)}</div>
                      <div className="text-xs text-muted">Free</div>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-muted">No free tee times in your window.</p>
            )}
          </section>
        ))
      )}
    </div>
  );
}
