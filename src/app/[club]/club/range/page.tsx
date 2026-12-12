import Link from "next/link";
import { requireMember } from "@/lib/data";
import { clubExtras, myRange, rangeDay } from "@/lib/extras-data";
import { bookRange, cancelRange } from "@/lib/extras-actions";
import { addDays, freeBays, minutesFromNow, rangePrice, rangeSlots } from "@/lib/extras";
import { formatMoney, gstOn } from "@/lib/billing";
import { formatDate, formatTime } from "@/lib/time";
import { ActionButton, ActionForm } from "@/components/extras/forms";

export default async function Range({
  params,
  searchParams,
}: {
  params: Promise<{ club: string }>;
  searchParams: Promise<{ date?: string; time?: string }>;
}) {
  const slug = (await params).club;
  const sp = await searchParams;
  const { club, member, now } = await requireMember(slug);
  const { range } = await clubExtras(club.id);
  if (range.bays <= 0)
    return (
      <div className="mx-auto max-w-lg">
        <h1 className="text-xl font-semibold">Driving range</h1>
        <p className="mt-3 text-neutral-600">Range booking is not open. Please ask at the desk.</p>
      </div>
    );
  const dates = Array.from({ length: range.windowDays }, (_, i) => addDays(now.date, i));
  const date = sp.date && dates.includes(sp.date) ? sp.date : dates[0];
  const [day, mine] = await Promise.all([rangeDay(club.id, date), myRange(club.id, member.id, now.date)]);
  const slots = rangeSlots(range).filter((t) => minutesFromNow(now, date, t) > 0);
  const free = (t: string) => freeBays(range, day.filter((b) => b.start_time === t).map((b) => b.bay)).length;
  const time = sp.time && slots.includes(sp.time) && free(sp.time) > 0 ? sp.time : null;
  const withGst = (p: number) => p + gstOn(p, club.billing.gstRate);
  const q = (d: string, t?: string) => `/${slug}/club/range?date=${d}${t ? `&time=${t}` : ""}`;

  return (
    <div className="mx-auto max-w-lg">
      <h1 className="text-xl font-semibold">Driving range</h1>
      <p className="mt-1 text-sm text-neutral-600">
        {range.slotMin} minutes in a bay: {formatMoney(withGst(rangePrice(range, 0)))}
        {range.bucketPrice ? `, plus ${formatMoney(withGst(rangePrice({ ...range, slotPrice: 0 }, 1)))} a bucket of balls` : ""}
        {club.billing.gstRate ? " (incl. GST)" : ""}. Charged to your club bill.
      </p>

      {mine.length > 0 && (
        <ul className="card mt-4 divide-y divide-neutral-100">
          {mine.map((b) => (
            <li key={b.id} className="flex items-center justify-between gap-2 p-3">
              <div>
                <div className="font-medium">{formatDate(b.play_date, "long")}, {formatTime(b.start_time)}</div>
                <div className="text-sm text-neutral-500">
                  Bay {b.bay}
                  {b.buckets ? ` · ${b.buckets} ${b.buckets === 1 ? "bucket" : "buckets"}` : ""}
                </div>
              </div>
              {minutesFromNow(now, b.play_date, b.start_time) > 0 && (
                <ActionButton action={cancelRange.bind(null, slug, b.id)} label="Cancel" confirm="Cancel this range booking?" />
              )}
            </li>
          ))}
        </ul>
      )}

      <div className="-mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {dates.map((d) => {
          const [wd, rest] = formatDate(d).split(", ");
          const on = d === date;
          return (
            <Link key={d} href={q(d)} className={`flex min-w-16 flex-col items-center rounded-xl border px-3 py-2 text-sm ${on ? "border-brand bg-brand text-white" : "border-neutral-200 bg-white"}`}>
              <span className={on ? "text-white/80" : "text-neutral-500"}>{d === now.date ? "Today" : wd}</span>
              <span className="whitespace-nowrap font-medium">{rest ?? wd}</span>
            </Link>
          );
        })}
      </div>

      {slots.length === 0 ? (
        <p className="mt-6 text-neutral-600">The range is closed for the rest of the day. Pick another day.</p>
      ) : (
        <ul className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-4">
          {slots.map((t) => {
            const n = free(t);
            return n === 0 ? (
              <li key={t} className="rounded-lg bg-neutral-100 p-2 text-center text-neutral-400">
                <div className="font-medium">{formatTime(t)}</div>
                <div className="text-xs">Full</div>
              </li>
            ) : (
              <li key={t}>
                <Link href={q(date, t)} scroll={false} className={`block rounded-lg border p-2 text-center ${t === time ? "border-brand bg-brand text-white" : "border-neutral-200 bg-white hover:border-brand"}`}>
                  <div className="font-medium">{formatTime(t)}</div>
                  <div className={`text-xs ${t === time ? "text-white/80" : "text-neutral-500"}`}>{n} {n === 1 ? "bay" : "bays"} free</div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {time && (
        <ActionForm action={bookRange.bind(null, slug)} submit="Book bay" toast className="card mt-4 space-y-3 p-4">
          <input type="hidden" name="date" value={date} />
          <input type="hidden" name="time" value={time} />
          <div>
            <div className="text-sm text-neutral-500">{formatDate(date, "long")}</div>
            <div className="text-2xl font-semibold">{formatTime(time)}</div>
          </div>
          <div>
            <label className="label" htmlFor="buckets">Buckets of balls</label>
            <select id="buckets" name="buckets" className="input" defaultValue={range.maxBuckets ? 1 : 0}>
              {Array.from({ length: range.maxBuckets + 1 }, (_, i) => (
                <option key={i} value={i}>
                  {i} · {formatMoney(withGst(rangePrice(range, i)))}
                </option>
              ))}
            </select>
          </div>
        </ActionForm>
      )}
    </div>
  );
}
