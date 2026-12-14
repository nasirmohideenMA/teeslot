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

  const greeting = now.minutes < 12 * 60 ? "Good morning" : now.minutes < 17 * 60 ? "Good afternoon" : "Good evening";
  const firstName = member.name.split(" ")[0];

  return (
    <div className="rise mx-auto max-w-lg">
      <div className="mb-5 flex flex-wrap items-center gap-x-2 gap-y-1">
        <p className="min-w-0 truncate text-[0.9375rem] text-muted">
          {greeting}, <span className="font-semibold text-ink">{firstName}</span>
        </p>
        {member.club_role && <span className="pill">{member.club_role}</span>}
      </div>
      {desk && (
        <Link href={`/${slug}${desk}`} className="card mb-3 flex items-center gap-4 p-4" data-testid="my-desk">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand">
            <Icon name="manage" className="size-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="eyebrow block text-muted">Your work</span>
            <span className="block truncate font-semibold">{landingLabel(desk)}</span>
          </span>
          <Icon name="chevron" className="chev size-4" />
        </Link>
      )}
      {next && (
        <Link href={`/${slug}/bookings/${next.id}`} className="card-hero mb-3 flex items-center gap-4 p-5">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-white/15 ring-1 ring-white/25">
            <Icon name="golf" className="size-6" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="eyebrow block text-white/70">Next round</span>
            <span className="num mt-0.5 block truncate text-lg font-semibold">
              {next.play_date === now.date ? "Today" : formatDate(next.play_date)} · {formatTime(next.tee_time)}
            </span>
            <span className="block truncate text-sm text-white/75">
              Hole {next.start_tee} · {next.players.length} {next.players.length === 1 ? "player" : "players"}
            </span>
          </span>
          <Icon name="chevron" className="size-4 shrink-0 text-white/70" />
        </Link>
      )}
      {notices.length > 0 && (
        <Link
          href={`/${slug}/club/notices`}
          className="card mb-3 flex min-h-12 items-center gap-3 px-4 py-2.5 text-sm transition-colors active:bg-canvas"
        >
          <Icon name="bell" className="size-[1.125rem] shrink-0 text-brand" />
          <span className="min-w-0 flex-1 truncate">{notices[0].title}</span>
          {notices.length > 1 && <span className="pill">{notices.length}</span>}
        </Link>
      )}
      <h1 className="mt-7">Book a tee time</h1>
      {blocked && (
        <Link href={`/${slug}/account`} className="note-error mt-3 block">
          {blocked} Booking is paused until it is paid. <span className="font-semibold underline">Pay</span>
        </Link>
      )}

      {/* Day and start hole stay in view while the times scroll. */}
      <div className="sticky top-[calc(3.5rem+env(safe-area-inset-top))] z-20 -mx-[1.125rem] mt-3 bg-canvas/92 px-[1.125rem] pt-2 pb-3 backdrop-blur-md md:top-14">
        <div className="-mx-[1.125rem] flex gap-2 overflow-x-auto px-[1.125rem] py-1 [scrollbar-width:none]">
          {dates.map((d) => {
            const [wd, rest] = formatDate(d).split(", ");
            const on = d === date;
            return (
              <Link
                key={d}
                href={q(d, tee)}
                aria-current={on ? "date" : undefined}
                className="chip min-h-0 min-w-[3.75rem] flex-col gap-0 px-3 py-2"
              >
                <span className={`text-[0.6875rem] font-semibold tracking-wide uppercase ${on ? "text-white/75" : "text-muted"}`}>
                  {d === now.date ? "Today" : wd}
                </span>
                <span className="num text-[0.9375rem] font-semibold">{rest ?? wd}</span>
              </Link>
            );
          })}
        </div>

        {rules.startTees.length > 1 && (
          <div className="seg mt-2.5">
            {rules.startTees.map((t) => (
              <Link key={t} href={q(date, t)} aria-current={t === tee ? "page" : undefined}>
                Hole {t} start
              </Link>
            ))}
          </div>
        )}
      </div>

      {times.length === 0 ? (
        <p className="empty mt-4">No more tee times today. Pick another day.</p>
      ) : (
        PERIODS.map(([label, from, to]) => {
          const part = times.filter((t) => t >= from && t < to);
          if (!part.length) return null;
          return (
            <section key={label}>
              <h2 className="section-title mt-5">{label}</h2>
              <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {part.map((t) => {
                  const b = byTime.get(t);
                  const block = blockFor(blocks, t, tee);
                  const mine = b?.players.some((p) => p.member_id === member.id);
                  if (mine)
                    return (
                      <li key={t}>
                        <Link href={`/${slug}/bookings/${b!.id}`} className={`${TILE} bg-brand text-white shadow-[var(--shadow-brand)]`}>
                          <span className="num font-semibold">{formatTime(t)}</span>
                          <span className="text-xs text-white/80">Your booking</span>
                        </Link>
                      </li>
                    );
                  const slotLink = `/${slug}/slot?date=${date}&time=${t}&tee=${tee}`;
                  const res = reservedAt(reserved, date, t, tee);
                  const wait = myWait(t);
                  if (block || (res && !res.member_ids.includes(member.id)))
                    return (
                      <li key={t} className={`${TILE} bg-sunken/60 text-faint`}>
                        <span className="num font-medium">{formatTime(t)}</span>
                        <span className="w-full truncate text-xs">{block ? block.reason : res!.group_name}</span>
                      </li>
                    );
                  const open = rules.maxPlayers - (b?.players.length ?? 0) - heldFor(t);
                  if (wait || b || open < rules.maxPlayers)
                    return (
                      <li key={t}>
                        <Link
                          href={slotLink}
                          className={`${TILE} ${open > 0 || wait ? "bg-amber-50 ring-1 ring-amber-200/80 ring-inset" : "bg-sunken/60 text-muted"}`}
                        >
                          <span className="num font-semibold">{formatTime(t)}</span>
                          <span className={`text-xs ${open > 0 || wait ? "font-medium text-amber-800" : ""}`}>
                            {wait?.status === "offered"
                              ? "Held for you"
                              : wait
                                ? "On waitlist"
                                : open > 0
                                  ? `${open} open`
                                  : "Full · waitlist"}
                          </span>
                        </Link>
                      </li>
                    );
                  return (
                    <li key={t}>
                      <Link
                        href={`/${slug}/book?date=${date}&time=${t}&tee=${tee}`}
                        className={`${TILE} bg-white shadow-[var(--shadow-card)] ring-1 ring-line/70 ring-inset hover:ring-brand/50`}
                      >
                        <span className="num font-semibold">{formatTime(t)}</span>
                        <span className="text-xs text-brand">{res ? res.group_name : "Free"}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })
      )}
    </div>
  );
}

/** One tee time tile. */
const TILE =
  "flex min-h-[3.75rem] flex-col items-center justify-center gap-0.5 rounded-[var(--radius-control)] px-2 py-2 text-center transition-transform duration-150 active:scale-[0.97]";

/** Times grouped so a long day is easy to scan. */
const PERIODS: [string, string, string][] = [
  ["Morning", "00:00", "12:00"],
  ["Afternoon", "12:00", "16:00"],
  ["Evening", "16:00", "24:00"],
];
