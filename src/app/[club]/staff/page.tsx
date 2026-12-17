import Link from "@/components/ui/Link";
import Fold from "@/components/ui/Fold";
import { dayBlocks, dayBookings, requirePermission } from "@/lib/data";
import { addDays, blockFor, slotTimes, toMinutes } from "@/lib/rules";
import { formatDate, formatTime, isDay } from "@/lib/time";
import { removeBlock } from "@/lib/actions";
import SheetBooking from "@/components/SheetBooking";
import BlockForm from "@/components/BlockForm";
import AutoRefresh from "@/components/booking/AutoRefresh";
import DayNav from "@/components/booking/DayNav";
import Icon, { type IconName } from "@/components/ui/Icon";
import { reservedAt, reservedTimes } from "@/lib/booking-data";
import { isLate, weekdayOf } from "@/lib/booking";
import { paceBoard } from "@/lib/pace-data";
import { setTodayFlag } from "@/lib/course-actions";
import { FLAG_NAMES, type Flag } from "@/lib/course";

export default async function TeeSheet({
  params,
  searchParams,
}: {
  params: Promise<{ club: string }>;
  searchParams: Promise<{ date?: string; tee?: string }>;
}) {
  const slug = (await params).club;
  const { club, now } = await requirePermission(slug, "teesheet");
  const sp = await searchParams;
  const date = isDay(sp.date ?? "") ? sp.date! : now.date;
  const { rules } = club;
  const [bookings, blocks, reserved] = await Promise.all([
    dayBookings(club.id, date),
    dayBlocks(club.id, date),
    reservedTimes(club.id, weekdayOf(date)),
  ]);
  const isToday = date === now.date;
  // Groups behind the club's pace right now (today only). The sheet works the same if this fails.
  const behind = isToday ? await paceBoard(club, now).then((b) => b.behind).catch(() => []) : [];
  const times = slotTimes(rules, date);
  const key = (t: string, tee: string) => `${t}|${tee}`;
  const byKey = new Map(bookings.map((b) => [key(b.tee_time, b.start_tee), b]));
  const free = times.flatMap((t) =>
    rules.startTees.filter((tee) => !byKey.has(key(t, tee)) && !blockFor(blocks, t, tee)).map((tee) => key(t, tee)),
  );
  const guests = bookings.flatMap((b) =>
    b.players.filter((p) => p.is_guest).map((p) => ({ ...p, time: b.tee_time, tee: b.start_tee, host: b.booked_by_name })),
  );
  const players = bookings.reduce((n, b) => n + b.players.length, 0);
  const arrived = bookings.reduce((n, b) => n + b.players.filter((p) => p.arrived).length, 0);
  const buggies = bookings.reduce((n, b) => n + b.buggies, 0);
  const caddies = bookings.reduce((n, b) => n + b.caddies, 0);

  // Phones show one starting hole at a time (the starter at hole 3 only needs hole 3); desktops show every hole.
  const tee = rules.startTees.includes(sp.tee ?? "") ? sp.tee! : rules.startTees[0];
  const link = (d: string, t = tee) => `/${slug}/staff?date=${d}${t !== rules.startTees[0] ? `&tee=${t}` : ""}`;
  // Next tee time still to go out today, marked on the sheet so the desk sees where the day is.
  const nextTime = isToday ? times.find((t) => toMinutes(t) >= now.minutes) : undefined;
  // A block over several tee times shows once, as one tall cell.
  const blockSpan = (i: number, tee: string) => {
    const b = blockFor(blocks, times[i], tee);
    if (!b) return 0;
    if (i > 0 && blockFor(blocks, times[i - 1], tee) === b && !byKey.has(key(times[i - 1], tee))) return -1;
    let n = 1;
    while (i + n < times.length && blockFor(blocks, times[i + n], tee) === b && !byKey.has(key(times[i + n], tee))) n++;
    return n;
  };
  const stats = [
    { label: "Bookings", value: bookings.length },
    { label: "Players", value: players },
    ...(isToday ? [{ label: "Arrived", value: `${arrived}`, of: players }] : []),
    { label: "Guests", value: guests.length },
    ...(buggies ? [{ label: buggies === 1 ? "Buggy" : "Buggies", value: buggies }] : []),
    ...(caddies ? [{ label: caddies === 1 ? "Caddie" : "Caddies", value: caddies }] : []),
  ];

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-muted">Tee sheet{isToday ? " · Today" : ""}</p>
          <h1 className="mt-0.5">{formatDate(date, "long")}</h1>
        </div>
        <DayNav
          date={date}
          today={now.date}
          prev={link(addDays(date, -1))}
          next={link(addDays(date, 1))}
          todayHref={link(now.date)}
          base={`/${slug}/staff?${tee !== rules.startTees[0] ? `tee=${tee}&` : ""}date=`}
        />
      </div>
      {isToday && <AutoRefresh seconds={30} />}

      {isToday && <FlagPicker slug={slug} flag={club.flag && club.flag_on === now.date ? club.flag : null} />}

      {behind.length > 0 && (
        <Link href={`/${slug}/staff/pace`} className="note-error mt-4 block" data-testid="behind-pace">
          <b>
            {behind.length} {behind.length === 1 ? "group" : "groups"} behind pace
          </b>
          <span className="mt-1 block space-y-0.5 text-sm">
            {behind.map((g) => (
              <span key={g.key} className="block">
                {formatTime(g.teeTime)} {g.lead}
                {g.hole ? ` · hole ${g.hole}` : ""} · {g.p.lateBy} min behind
              </span>
            ))}
          </span>
          <span className="mt-1 block text-sm font-medium underline">Pace of play</span>
        </Link>
      )}

      <div className="card mt-5 flex flex-wrap items-stretch">
        <div className="grid w-full auto-cols-fr grid-flow-col divide-x divide-line sm:w-auto sm:flex-1">
          {stats.map((s) => (
            <div key={s.label} className="stat">
              <b>
                {s.value}
                {"of" in s && <small className="hidden text-sm font-normal text-muted sm:inline"> / {s.of}</small>}
              </b>
              <span>{s.label}</span>
            </div>
          ))}
        </div>
        <div className="flex w-full items-center justify-around gap-1 border-t border-line px-2 py-1.5 sm:w-auto sm:justify-end sm:border-t-0 sm:border-l">
          <ToolLink href={`/${slug}/staff/print?date=${date}`} icon="doc" label="Print" />
          <ToolLink href={`/${slug}/staff/export?date=${date}`} icon="list" label="CSV" plain />
          <ToolLink href={`/${slug}/staff/checkin`} icon="qr" label="Check-in QR" />
        </div>
      </div>

      {rules.startTees.length > 1 && (
        <nav className="seg mt-5 sm:hidden" aria-label="Starting hole">
          {rules.startTees.map((t) => (
            <Link key={t} href={link(date, t)} aria-current={t === tee ? "page" : undefined}>
              Hole {t}
            </Link>
          ))}
        </nav>
      )}

      <div className="mt-4 overflow-x-auto sm:mt-6">
        <table className="w-full border-separate border-spacing-y-1.5 text-sm sm:min-w-[640px]">
          <thead className="hidden sm:table-header-group">
            <tr className="text-left text-xs font-medium text-muted">
              <th className="w-16 px-1 pb-1 font-medium sm:w-24 sm:px-2">Time</th>
              {rules.startTees.map((t) => (
                <th key={t} className={`px-1.5 pb-1 font-medium ${t === tee ? "" : "hidden sm:table-cell"}`}>
                  Hole {t}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {times.map((t, i) => {
              const past = isToday && nextTime != null && toMinutes(t) < toMinutes(nextTime);
              const isNext = t === nextTime;
              return (
                <tr key={t}>
                  <td className="px-1 pt-3 align-top sm:px-2">
                    <span
                      className={`num whitespace-nowrap text-xs font-semibold sm:text-sm ${
                        isNext ? "rounded-full bg-brand px-2 py-1 text-white shadow-[var(--shadow-brand)]" : past ? "text-faint" : "text-ink"
                      }`}
                    >
                      {formatTime(t)}
                    </span>
                  </td>
                  {rules.startTees.map((tee2) => {
                    const hide = tee2 === tee ? "" : "hidden sm:table-cell";
                    const b = byKey.get(key(t, tee2));
                    const span = b ? 0 : blockSpan(i, tee2);
                    if (span < 0) return null;
                    const block = span ? blockFor(blocks, t, tee2) : undefined;
                    const res = reservedAt(reserved, date, t, tee2);
                    return (
                      <td key={tee2} rowSpan={span > 1 ? span : undefined} className={`h-px px-1 align-top sm:px-1.5 ${hide}`}>
                        {b ? (
                          <SheetBooking slug={slug} booking={b} freeSlots={free} late={isToday && isLate(rules, now, date, t)} />
                        ) : block ? (
                          <div className="flex h-full min-h-11 flex-col rounded-[var(--radius-control)] bg-[repeating-linear-gradient(135deg,var(--color-sunken)_0,var(--color-sunken)_8px,var(--color-canvas)_8px,var(--color-canvas)_16px)] px-3 py-2 text-muted">
                            <span className="font-medium text-ink">{block.reason}</span>
                            {span > 1 && (
                              <span className="text-xs">
                                {formatTime(block.start_time.slice(0, 5))} to {formatTime(block.end_time.slice(0, 5))}
                              </span>
                            )}
                          </div>
                        ) : (
                          <Link
                            href={`/${slug}/book?date=${date}&time=${t}&tee=${tee2}&staff=1`}
                            className={`flex min-h-11 items-center gap-1.5 rounded-[var(--radius-control)] border border-dashed px-3 text-faint transition-colors hover:border-brand hover:bg-brand-soft hover:text-brand ${
                              past ? "border-line" : "border-line-strong"
                            }`}
                          >
                            <Icon name="plus" className="size-4" />
                            Book{res ? <span className="text-xs"> · {res.group_name} only</span> : ""}
                          </Link>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="mt-10 grid gap-x-6 gap-y-2 md:grid-cols-2">
        <section>
          <h2 className="section-title mt-0">Guest fees{guests.length ? ` · ${guests.length}` : ""}</h2>
          {guests.length === 0 ? (
            <p className="muted px-1">No guests this day.</p>
          ) : (
            <ul className="list">
              {guests.map((g) => (
                <li key={g.id} className="row justify-between text-sm">
                  <div className="min-w-0">
                    <div className="truncate font-medium">{g.name}</div>
                    <div className="truncate text-muted">
                      {formatTime(g.time)} · on {g.host}&apos;s bill
                    </div>
                  </div>
                  <div className="num shrink-0 text-right font-medium">
                    ₹{(g.guest_fee ?? 0).toLocaleString("en-IN")}
                    <div className="text-xs font-normal text-muted">+ GST</div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <h2 className="section-title">Blocked times</h2>
          {blocks.length > 0 && (
            <ul className="list mb-2">
              {blocks.map((b) => (
                <li key={b.id} className="row justify-between text-sm">
                  <div className="min-w-0">
                    <div className="truncate font-medium">
                      {b.closure ? "Course closed: " : ""}
                      {b.reason}
                    </div>
                    <div className="text-muted">
                      {formatTime(b.start_time.slice(0, 5))} to {formatTime(b.end_time.slice(0, 5))} ·{" "}
                      {b.start_tee ? `Hole ${b.start_tee}` : "Both tees"}
                    </div>
                  </div>
                  <form action={removeBlock.bind(null, slug, b.id)}>
                    <button className="min-h-11 px-2 text-sm font-medium text-red-700">Remove</button>
                  </form>
                </li>
              ))}
            </ul>
          )}
          <Fold title="Block times">
            <BlockForm slug={slug} date={date} tees={rules.startTees} />
          </Fold>
        </section>
      </div>
    </div>
  );
}

function ToolLink({ href, icon, label, plain }: { href: string; icon: IconName; label: string; plain?: boolean }) {
  const cls =
    "inline-flex min-h-10 items-center gap-1.5 rounded-[var(--radius-control)] px-3 text-sm font-medium text-ink-soft hover:bg-canvas";
  const body = (
    <>
      <Icon name={icon} className="size-4 text-muted" />
      {label}
    </>
  );
  // CSV is a file download, so a plain link rather than a client-side page change.
  return plain ? (
    <a className={cls} href={href}>
      {body}
    </a>
  ) : (
    <Link className={cls} href={href}>
      {body}
    </Link>
  );
}

/** Today's flag on every green: players' distances go to it. Not set = distances to the middle, as usual. */
function FlagPicker({ slug, flag }: { slug: string; flag: Flag | null }) {
  const opts: (Flag | null)[] = ["front", "middle", "back", null];
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 text-sm" data-testid="flag-picker">
      <span className="font-medium">Today&apos;s flag</span>
      {opts.map((f) => {
        const on = f === flag;
        return (
          <form key={f ?? "none"} action={setTodayFlag.bind(null, slug, f ?? "")}>
            <button
              className={`inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3 ${on ? "border-brand bg-brand-soft font-semibold text-brand" : "border-line bg-white"}`}
              aria-pressed={on}
            >
              {f && <span className="size-3 rounded-full ring-1 ring-neutral-400" style={{ background: FLAG_NAMES[f].hex }} aria-hidden />}
              {f ? `${FLAG_NAMES[f].colour} · ${FLAG_NAMES[f].word.toLowerCase()}` : "Not set"}
            </button>
          </form>
        );
      })}
    </div>
  );
}
