import Link from "next/link";
import { clubMembers, requirePermission } from "@/lib/data";
import { clubExtras, rangeDay } from "@/lib/extras-data";
import { cancelRange, deskRange, setRangePaid } from "@/lib/extras-actions";
import { addDays, rangeSlots } from "@/lib/extras";
import { formatMoney, gstOn } from "@/lib/billing";
import { formatDate, formatTime } from "@/lib/time";
import { ActionButton, RangeDeskForm } from "@/components/extras/forms";

/** Range desk: every bay and slot for a day; book walk-ins and members, mark walk-ins paid. */
export default async function RangeDesk({
  params,
  searchParams,
}: {
  params: Promise<{ club: string }>;
  searchParams: Promise<{ date?: string }>;
}) {
  const slug = (await params).club;
  const sp = await searchParams;
  const { club, now } = await requirePermission(slug, "teesheet");
  const { range } = await clubExtras(club.id);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(sp.date ?? "") ? sp.date! : now.date;
  const [day, members] = await Promise.all([rangeDay(club.id, date), clubMembers(club.id)]);
  const slots = rangeSlots(range);
  const at = new Map(day.map((b) => [`${b.start_time}|${b.bay}`, b]));
  const unpaid = day.filter((b) => !b.member_id && !b.paid);
  const total = (p: number) => formatMoney(p + gstOn(p, club.billing.gstRate));

  return (
    <div className="space-y-6">
      <div>
        <Link href={`/${slug}/club`} className="text-sm text-neutral-600">← Club</Link>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-xl font-semibold">Range · {formatDate(date, "long")}</h1>
          <div className="flex gap-2 text-sm">
            <Link className="btn-quiet" href={`?date=${addDays(date, -1)}`}>← Previous day</Link>
            {date !== now.date && <Link className="btn-quiet" href="?">Today</Link>}
            <Link className="btn-quiet" href={`?date=${addDays(date, 1)}`}>Next day →</Link>
          </div>
        </div>
      </div>
      {range.bays <= 0 ? (
        <p className="text-neutral-600">Range booking is off. The secretary can set the number of bays in Lesson and range settings.</p>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
          <div className="card overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-neutral-200 text-left text-neutral-500">
                  <th className="p-2">Time</th>
                  {Array.from({ length: range.bays }, (_, i) => (
                    <th key={i} className="p-2">Bay {i + 1}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {slots.map((t) => (
                  <tr key={t}>
                    <td className="whitespace-nowrap p-2 font-medium">{formatTime(t)}</td>
                    {Array.from({ length: range.bays }, (_, i) => {
                      const b = at.get(`${t}|${i + 1}`);
                      return (
                        <td key={i} className="p-1 align-top">
                          {b && (
                            <div className={`rounded px-1.5 py-1 text-xs ${b.member_id ? "bg-brand/10" : b.paid ? "bg-green-50" : "bg-amber-50"}`}>
                              <div className="font-medium">{b.name}</div>
                              <div className="text-neutral-500">
                                {b.buckets} bkt · {b.member_id ? "bill" : b.paid ? "paid" : "to pay"}
                              </div>
                            </div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="space-y-6">
            <RangeDeskForm
              action={deskRange.bind(null, slug)}
              date={date}
              slots={slots}
              bays={range.bays}
              maxBuckets={range.maxBuckets}
              members={members.map((m) => ({ id: m.id, name: m.name }))}
            />
            <section>
              <h2 className="font-semibold">Bookings this day</h2>
              <ul className="card mt-2 divide-y divide-neutral-100 text-sm">
                {day.map((b) => (
                  <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 p-2">
                    <span>
                      {formatTime(b.start_time)} · bay {b.bay} · {b.name} · {total(b.amount)}
                      {!b.member_id && !b.paid && <span className="text-amber-700"> · to pay</span>}
                    </span>
                    <span className="flex gap-2">
                      {!b.member_id && (
                        <ActionButton action={setRangePaid.bind(null, slug, b.id, !b.paid)} label={b.paid ? "Unpaid" : "Paid"} className="underline" />
                      )}
                      <ActionButton action={cancelRange.bind(null, slug, b.id)} label="Cancel" confirm="Cancel this booking?" className="text-red-700 underline" />
                    </span>
                  </li>
                ))}
                {!day.length && <li className="p-2 text-neutral-500">No bookings.</li>}
              </ul>
              {unpaid.length > 0 && <p className="mt-2 text-sm text-amber-700">{unpaid.length} visitor {unpaid.length === 1 ? "booking" : "bookings"} still to pay.</p>}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
