import Link from "next/link";
import { requireMember, dayBookings, dayBlocks, myBookings } from "@/lib/data";
import { bookableDates, blockFor, minutesUntil, slotTimes } from "@/lib/rules";
import { formatDate, formatTime } from "@/lib/time";
import { bookingBlock } from "@/lib/ledger";
import { reservedAt, reservedTimes } from "@/lib/booking-data";
import { weekdayOf } from "@/lib/booking";
import { db } from "@/lib/db";
import { listNotices } from "@/lib/extras-data";
import { sortNotices } from "@/lib/extras";
import Icon from "@/components/ui/Icon";
import { landingFor, landingLabel } from "@/lib/permissions";

export default async function BookPage({
  params,
  searchParams,
}: {
  params: Promise<{ club: string }>;
  searchParams: Promise<{ date?: string; tee?: string }>;
}) {
  const slug = (await params).club;
  const sp = await searchParams;
  const { club, member, now } = await requireMember(slug);
  const { rules } = club;
  const dates = bookableDates(rules, now, member.category);
  // After the last tee time of the day, open on tomorrow instead of an empty today.
  const todayLeft = slotTimes(rules, dates[0]).some((t) => minutesUntil(now, dates[0], t) > 0);
  const date = sp.date && dates.includes(sp.date) ? sp.date : (!todayLeft && dates[1]) || dates[0];
  const tee = sp.tee && rules.startTees.includes(sp.tee) ? sp.tee : rules.startTees[0];

  const [bookings, blocks, blocked, reserved, waits, allNotices, mine, coach] = await Promise.all([
    dayBookings(club.id, date),
    dayBlocks(club.id, date),
    bookingBlock(club, member, now.date),
    reservedTimes(club.id, weekdayOf(date)),
    db()`select to_char(tee_time, 'HH24:MI') as time, member_id, status from waitlist
      where club_id = ${club.id} and play_date = ${date} and start_tee = ${tee}
        and (status = 'waiting' or (status = 'offered' and offer_until > now()))`,
    listNotices(club.id),
    myBookings(club.id, member.id, now.date),
    member.role === "staff"
      ? db()`select 1 from coaches where club_id = ${club.id} and member_id = ${member.id} and active`.then((r) => r.length > 0)
      : false,
  ]);
  // Committee, staff and the secretary also play: their own screen comes first, then booking as usual.
  const desk = member.role === "member" ? null : landingFor(member, { coach });
  const next = mine.find((b) => minutesUntil(now, b.play_date, b.tee_time) > -60);
  const notices = sortNotices(allNotices, now.date);
  const heldFor = (t: string) => waits.filter((w) => w.time === t && w.status === "offered" && w.member_id !== member.id).length;
  const myWait = (t: string) => waits.find((w) => w.time === t && w.member_id === member.id);
  const byTime = new Map(bookings.filter((b) => b.start_tee === tee).map((b) => [b.tee_time, b]));
  const times = slotTimes(rules, date).filter((t) => minutesUntil(now, date, t) > 0);
  const q = (d: string, t: string) => `/${slug}?date=${d}&tee=${t}`;

  return (
    <div className="mx-auto max-w-lg">
      <p className="mb-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-lg font-semibold">
        <span className="min-w-0 truncate">Hello, {member.name}</span>
        {member.club_role && <span className="pill">{member.club_role}</span>}
      </p>
      {desk && (
        <Link href={`/${slug}${desk}`} className="card mb-4 flex items-center gap-4 p-4" data-testid="my-desk">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand">
            <Icon name="manage" className="size-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-medium tracking-wide text-muted uppercase">Your work</span>
            <span className="block truncate font-semibold">{landingLabel(desk)}</span>
          </span>
          <Icon name="chevron" className="size-4 shrink-0 text-brand" />
        </Link>
      )}
      {next && (
        <Link
          href={`/${slug}/bookings/${next.id}`}
          className="card mb-4 flex items-center gap-4 border-brand/40 bg-brand-soft p-4"
        >
          <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand text-white">
            <Icon name="golf" className="size-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-medium tracking-wide text-brand uppercase">Next round</span>
            <span className="block truncate font-semibold">
              {next.play_date === now.date ? "Today" : formatDate(next.play_date)} · {formatTime(next.tee_time)}
            </span>
            <span className="block truncate text-sm text-muted">
              Hole {next.start_tee} · {next.players.length} {next.players.length === 1 ? "player" : "players"}
            </span>
          </span>
          <Icon name="chevron" className="size-4 shrink-0 text-brand" />
        </Link>
      )}
      {notices.length > 0 && (
        <Link
          href={`/${slug}/club/notices`}
          className="mb-4 flex min-h-11 items-center gap-2 rounded-xl bg-white px-3 text-sm ring-1 ring-line"
        >
          <Icon name="bell" className="size-4 shrink-0 text-brand" />
          <span className="min-w-0 flex-1 truncate">{notices[0].title}</span>
          {notices.length > 1 && <span className="pill">{notices.length}</span>}
        </Link>
      )}
      <h1>Book a tee time</h1>
      {blocked && (
        <Link href={`/${slug}/account`} className="mt-3 block rounded-xl bg-red-50 p-3 text-sm text-red-700">
          {blocked} Booking is paused until it is paid. <span className="underline">Pay</span>
        </Link>
      )}

      <div className="-mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {dates.map((d) => {
          const [wd, rest] = formatDate(d).split(", ");
          const on = d === date;
          return (
            <Link
              key={d}
              href={q(d, tee)}
              className={`flex min-w-16 shrink-0 flex-col items-center rounded-2xl border px-3 py-2 text-sm ${on ? "border-brand bg-brand text-white" : "border-line bg-white"}`}
            >
              <span className={on ? "text-white/80" : "text-neutral-500"}>{d === now.date ? "Today" : wd}</span>
              <span className="font-medium">{rest ?? wd}</span>
            </Link>
          );
        })}
      </div>

      {rules.startTees.length > 1 && (
        <div className="seg mt-4">
          {rules.startTees.map((t) => (
            <Link key={t} href={q(date, t)} aria-current={t === tee ? "page" : undefined}>
              Hole {t} start
            </Link>
          ))}
        </div>
      )}

      {times.length === 0 ? (
        <p className="muted mt-6">No more tee times today. Pick another day.</p>
      ) : (
        <ul className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-4">
          {times.map((t) => {
            const b = byTime.get(t);
            const block = blockFor(blocks, t, tee);
            const mine = b?.players.some((p) => p.member_id === member.id);
            if (mine)
              return (
                <li key={t}>
                  <Link
                    href={`/${slug}/bookings/${b!.id}`}
                    className="block rounded-xl border-2 border-brand bg-white px-2 py-2.5 text-center"
                  >
                    <div className="font-medium">{formatTime(t)}</div>
                    <div className="text-xs text-brand">Your booking</div>
                  </Link>
                </li>
              );
            const slotLink = `/${slug}/slot?date=${date}&time=${t}&tee=${tee}`;
            const res = reservedAt(reserved, date, t, tee);
            const wait = myWait(t);
            if (block || (res && !res.member_ids.includes(member.id)))
              return (
                <li key={t} className="rounded-xl bg-neutral-100 px-2 py-2.5 text-center text-neutral-400">
                  <div className="font-medium">{formatTime(t)}</div>
                  <div className="truncate text-xs">{block ? block.reason : res!.group_name}</div>
                </li>
              );
            const open = rules.maxPlayers - (b?.players.length ?? 0) - heldFor(t);
            if (wait || b || open < rules.maxPlayers)
              return (
                <li key={t}>
                  <Link
                    href={slotLink}
                    className={`block rounded-xl border px-2 py-2.5 text-center ${open > 0 ? "border-amber-300 bg-amber-50" : "border-neutral-200 bg-neutral-100 text-neutral-500"}`}
                  >
                    <div className="font-medium">{formatTime(t)}</div>
                    <div className={`text-xs ${open > 0 ? "text-amber-800" : ""}`}>
                      {wait?.status === "offered"
                        ? "Held for you"
                        : wait
                          ? "On waitlist"
                          : open > 0
                            ? `${open} open`
                            : "Full · waitlist"}
                    </div>
                  </Link>
                </li>
              );
            return (
              <li key={t}>
                <Link
                  href={`/${slug}/book?date=${date}&time=${t}&tee=${tee}`}
                  className="block rounded-xl border border-line bg-white px-2 py-2.5 text-center hover:border-brand"
                >
                  <div className="font-medium">{formatTime(t)}</div>
                  <div className="text-xs text-neutral-500">{res ? res.group_name : "Free"}</div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
