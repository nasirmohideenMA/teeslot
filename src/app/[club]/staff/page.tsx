import Link from "next/link";
import Fold from "@/components/ui/Fold";
import { dayBlocks, dayBookings, requirePermission } from "@/lib/data";
import { addDays, blockFor, slotTimes } from "@/lib/rules";
import { formatDate, formatTime, isDay } from "@/lib/time";
import { removeBlock } from "@/lib/actions";
import SheetBooking from "@/components/SheetBooking";
import BlockForm from "@/components/BlockForm";
import AutoRefresh from "@/components/booking/AutoRefresh";
import { reservedAt, reservedTimes } from "@/lib/booking-data";
import { isLate, weekdayOf } from "@/lib/booking";

export default async function TeeSheet({
  params,
  searchParams,
}: {
  params: Promise<{ club: string }>;
  searchParams: Promise<{ date?: string }>;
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

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto">Tee sheet · {formatDate(date, "long")}</h1>
        <Link className="btn-quiet" href={`/${slug}/staff?date=${addDays(date, -1)}`}>‹ Prev</Link>
        <Link className="btn-quiet" href={`/${slug}/staff?date=${now.date}`}>Today</Link>
        <Link className="btn-quiet" href={`/${slug}/staff?date=${addDays(date, 1)}`}>Next ›</Link>
        <form className="flex gap-2">
          <input type="date" name="date" defaultValue={date} className="input py-1.5" />
          <button className="btn-quiet">Go</button>
        </form>
      </div>
      {isToday && <AutoRefresh seconds={30} />}
      <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <p className="mr-auto text-neutral-600">
          {plural(bookings.length, "booking")} · {plural(players, "player")} · {plural(guests.length, "guest")}
          {isToday ? ` · ${arrived} arrived` : ""}
          {buggies ? ` · ${plural(buggies, "buggy")}`.replace("buggys", "buggies") : ""}
          {caddies ? ` · ${plural(caddies, "caddie")}` : ""}
        </p>
        <Link className="text-brand underline" href={`/${slug}/staff/print?date=${date}`}>Print day sheet</Link>
        <a className="text-brand underline" href={`/${slug}/staff/export?date=${date}`}>Download CSV</a>
        <Link className="text-brand underline" href={`/${slug}/staff/checkin`}>Check-in QR code</Link>
      </div>

      <div className="mt-4 overflow-x-auto">
        <table className="w-full border-separate sm:min-w-[640px] border-spacing-y-1 text-sm">
          <thead>
            <tr className="text-left text-neutral-500">
              <th className="w-16 px-1 font-medium sm:w-24 sm:px-2">Time</th>
              {rules.startTees.map((t) => (
                <th key={t} className="px-2 font-medium">Hole {t}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {times.map((t) => (
              <tr key={t}>
                <td className="whitespace-nowrap px-1 pt-2 align-top text-xs font-medium sm:px-2 sm:text-sm">{formatTime(t)}</td>
                {rules.startTees.map((tee) => {
                  const b = byKey.get(key(t, tee));
                  const block = blockFor(blocks, t, tee);
                  const res = reservedAt(reserved, date, t, tee);
                  return (
                    <td key={tee} className="px-1 align-top">
                      {b ? (
                        <SheetBooking slug={slug} booking={b} freeSlots={free} late={isToday && isLate(rules, now, date, t)} />
                      ) : block ? (
                        <div className="rounded-lg bg-neutral-200 px-3 py-2 text-neutral-600">{block.reason}</div>
                      ) : (
                        <Link
                          href={`/${slug}/book?date=${date}&time=${t}&tee=${tee}&staff=1`}
                          className="block rounded-lg border border-dashed border-neutral-300 px-3 py-2 text-neutral-400 hover:border-brand hover:text-brand"
                        >
                          + Book{res ? ` · ${res.group_name} only` : ""}
                        </Link>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-8 grid gap-6 md:grid-cols-2">
        <section>
          <h2 className="font-semibold">Guest fees</h2>
          {guests.length === 0 ? (
            <p className="mt-2 text-sm text-neutral-600">No guests this day.</p>
          ) : (
            <ul className="card mt-2 divide-y divide-neutral-100">
              {guests.map((g) => (
                <li key={g.id} className="flex items-center justify-between gap-2 p-3 text-sm">
                  <div>
                    <div className="font-medium">{g.name}</div>
                    <div className="text-neutral-500">
                      {formatTime(g.time)} · guest of {g.host}
                    </div>
                  </div>
                  <div className="text-right">
                    <div>₹{(g.guest_fee ?? 0).toLocaleString("en-IN")} + GST</div>
                    <div className="text-xs text-neutral-500">On {g.host}&apos;s bill</div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <h2 className="font-semibold">Blocked times</h2>
          <ul className="mt-2 space-y-2">
            {blocks.map((b) => (
              <li key={b.id} className="card flex items-center justify-between p-3 text-sm">
                <span>
                  {formatTime(b.start_time)} to {formatTime(b.end_time)} · {b.start_tee ? `Hole ${b.start_tee}` : "Both tees"} ·{" "}
                  {b.closure ? "Course closed: " : ""}
                  {b.reason}
                </span>
                <form action={removeBlock.bind(null, slug, b.id)}>
                  <button className="text-red-600">Remove</button>
                </form>
              </li>
            ))}
          </ul>
          <Fold title="Block times" className="mt-2">
            <BlockForm slug={slug} date={date} tees={rules.startTees} />
          </Fold>
        </section>
      </div>
    </div>
  );
}

function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}
