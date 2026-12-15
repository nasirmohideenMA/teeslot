import Icon from "@/components/ui/Icon";
import Link from "@/components/ui/Link";
import { redirect } from "next/navigation";
import { dayBlocks, dayBookings, requireMember } from "@/lib/data";
import { blockFor, minutesUntil } from "@/lib/rules";
import { formatDate, formatTime, isClock, isDay } from "@/lib/time";
import { db } from "@/lib/db";
import { reservedAt, reservedTimes } from "@/lib/booking-data";
import { spotsForMe, weekdayOf } from "@/lib/booking";
import SlotActions from "@/components/booking/SlotActions";

/** One tee time as members see it: who is playing, open spots to join, or the waitlist when it is full. */
export default async function SlotPage({
  params,
  searchParams,
}: {
  params: Promise<{ club: string }>;
  searchParams: Promise<{ date?: string; time?: string; tee?: string }>;
}) {
  const slug = (await params).club;
  const { date = "", time = "", tee = "" } = await searchParams;
  const { club, member, now } = await requireMember(slug);
  if (!isDay(date) || !isClock(time) || !club.rules.startTees.includes(tee)) redirect(`/${slug}`);
  const [bookings, blocks, reserved, waits] = await Promise.all([
    dayBookings(club.id, date),
    dayBlocks(club.id, date),
    reservedTimes(club.id, weekdayOf(date)),
    db()`
      select id, member_id, status, offer_until from waitlist
      where club_id = ${club.id} and play_date = ${date} and tee_time = ${time} and start_tee = ${tee}
        and (status = 'waiting' or (status = 'offered' and offer_until > now()))
      order by created_at`,
  ]);
  const b = bookings.find((x) => x.tee_time === time && x.start_tee === tee);
  if (b?.players.some((p) => p.member_id === member.id)) redirect(`/${slug}/bookings/${b.id}`);
  const block = blockFor(blocks, time, tee);
  const res = reservedAt(reserved, date, time, tee);
  const held = waits.filter((w) => w.status === "offered" && w.member_id !== member.id).length;
  const open = spotsForMe(club.rules.maxPlayers, b?.players.length ?? 0, held);
  const mine = waits.find((w) => w.member_id === member.id);
  const place = mine ? waits.filter((w) => w.status === "waiting").findIndex((w) => w.id === mine.id) + 1 : 0;
  const passed = minutesUntil(now, date, time) <= 0;
  const until = mine?.status === "offered"
    ? new Date(mine.offer_until).toLocaleTimeString("en-IN", { timeZone: club.timezone, hour: "numeric", minute: "2-digit" }).toUpperCase()
    : "";

  return (
    <div className="mx-auto max-w-lg">
      <Link href={`/${slug}/tee-times?date=${date}&tee=${tee}`} className="-ml-1 inline-flex min-h-11 items-center gap-1 text-sm text-muted hover:text-ink"><Icon name="back" className="size-4" />Back</Link>
      <div className="card mt-3 p-4">
        <div className="text-sm text-muted">{formatDate(date, "long")}</div>
        <div className="text-2xl font-semibold">{formatTime(time)}</div>
        <div className="text-sm text-muted">
          Starting at hole {tee}
          {b ? ` · ${b.holes} holes` : ""}
        </div>
        {b && (
          <ul className="mt-3 space-y-1 border-t border-line/70 pt-3">
            {b.players.map((p) => (
              <li key={p.id} className="flex justify-between">
                <span>{p.name}</span>
                <span className="text-sm text-muted">{p.is_guest ? "Guest" : p.member_id === b.booked_by ? "Host" : "Member"}</span>
              </li>
            ))}
            {Array.from({ length: Math.max(0, club.rules.maxPlayers - b.players.length) }, (_, i) => (
              <li key={`open${i}`} className="text-amber-700">Open spot</li>
            ))}
          </ul>
        )}
      </div>

      {passed ? (
        <p className="mt-4 text-muted">This tee time has passed.</p>
      ) : block ? (
        <p className="mt-4 text-muted">This time is blocked: {block.reason}.</p>
      ) : res && !res.member_ids.includes(member.id) ? (
        <p className="mt-4 text-muted">This time is reserved for {res.group_name}.</p>
      ) : (
        <div className="mt-4 space-y-3">
          {mine?.status === "offered" && (
            <p className="rounded-lg bg-brand-soft p-3 text-brand-dark">A spot is held for you until {until}. Take it now!</p>
          )}
          {open > 0 && !b && (
            <Link href={`/${slug}/book?date=${date}&time=${time}&tee=${tee}`} className="btn w-full">
              Book this tee time
            </Link>
          )}
          <SlotActions
            slug={slug}
            date={date}
            time={time}
            tee={tee}
            bookingId={open > 0 && b ? b.id : null}
            openSpots={open}
            waitlistId={mine?.id ?? null}
            offered={mine?.status === "offered"}
            waitPlace={place}
            canWait={open < 1}
            queue={waits.filter((w) => w.status === "waiting").length}
          />
        </div>
      )}
    </div>
  );
}
