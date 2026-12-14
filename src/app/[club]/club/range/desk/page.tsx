import { clubMembers, requirePermission } from "@/lib/data";
import { clubExtras, rangeDay } from "@/lib/extras-data";
import { cancelRange, deskRange, setRangePaid } from "@/lib/extras-actions";
import { addDays, rangeSlots } from "@/lib/extras";
import { formatMoney, gstOn } from "@/lib/billing";
import { formatDate, formatTime, isDay } from "@/lib/time";
import { ActionButton, RangeDeskForm } from "@/components/extras/forms";
import DayNav from "@/components/booking/DayNav";
import { PageHead } from "@/components/ui/Rows";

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
  const date = isDay(sp.date ?? "") ? sp.date! : now.date;
  const [day, members] = await Promise.all([rangeDay(club.id, date), clubMembers(club.id)]);
  const slots = rangeSlots(range);
  const at = new Map(day.map((b) => [`${b.start_time}|${b.bay}`, b]));
  const unpaid = day.filter((b) => !b.member_id && !b.paid);
  const total = (p: number) => formatMoney(p + gstOn(p, club.billing.gstRate));

  const buckets = day.reduce((n, b) => n + b.buckets, 0);
  const tone = (b: (typeof day)[number]) =>
    b.member_id ? "bg-brand-soft text-brand-dark" : b.paid ? "bg-sunken text-ink-soft" : "bg-amber-50 text-amber-900";

  return (
    <div>
      <PageHead
        back={{ href: `/${slug}/manage`, label: "Manage" }}
        title={
          <>
            <span className="block text-sm font-medium tracking-normal text-muted">Range{date === now.date ? " · Today" : ""}</span>
            {formatDate(date, "long")}
          </>
        }
        action={
          <DayNav
            date={date}
            today={now.date}
            prev={`?date=${addDays(date, -1)}`}
            next={`?date=${addDays(date, 1)}`}
            todayHref="?"
            base="?date="
          />
        }
      />
      {range.bays <= 0 ? (
        <p className="empty">Range booking is off. The secretary can set the number of bays in Lesson and range settings.</p>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
          <div className="space-y-4">
            <div className="card grid grid-cols-3 divide-x divide-line">
              <div className="stat"><b>{day.length}</b><span>Bookings</span></div>
              <div className="stat"><b>{buckets}</b><span>Buckets</span></div>
              <div className="stat"><b className={unpaid.length ? "text-amber-700" : ""}>{unpaid.length}</b><span>To pay</span></div>
            </div>
            <div className="card overflow-x-auto">
              <table className="w-full border-separate border-spacing-0 text-sm">
                <thead>
                  <tr className="text-left text-xs font-medium text-muted">
                    <th className="sticky left-0 z-10 border-b border-line bg-white px-3 py-2.5 font-medium">Time</th>
                    {Array.from({ length: range.bays }, (_, i) => (
                      <th key={i} className="min-w-[5.75rem] border-b border-line px-1 py-2.5 font-medium whitespace-nowrap">Bay {i + 1}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {slots.map((t) => (
                    <tr key={t}>
                      <td className="num sticky left-0 z-10 border-b border-line/60 bg-white px-3 py-1.5 align-top text-xs font-semibold whitespace-nowrap">
                        {formatTime(t)}
                      </td>
                      {Array.from({ length: range.bays }, (_, i) => {
                        const b = at.get(`${t}|${i + 1}`);
                        return (
                          <td key={i} className="border-b border-line/60 p-1 align-top">
                            {b && (
                              <div className={`rounded-[var(--radius-chip)] px-2 py-1 text-xs ${tone(b)}`} title={b.name}>
                                <div className="truncate font-medium">{b.name}</div>
                                <div className="opacity-75">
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
              <h2 className="section-title mt-0">Bookings this day</h2>
              {day.length === 0 ? (
                <p className="empty">No bookings.</p>
              ) : (
                <ul className="list">
                  {day.map((b) => (
                    <li key={b.id} className="row text-sm">
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium">{b.name}</div>
                        <div className="num text-muted">
                          {formatTime(b.start_time)} · Bay {b.bay} · {total(b.amount)}
                          {!b.member_id && !b.paid && <span className="font-medium text-amber-700"> · to pay</span>}
                        </div>
                      </div>
                      {!b.member_id && (
                        <ActionButton
                          action={setRangePaid.bind(null, slug, b.id, !b.paid)}
                          label={b.paid ? "Unpaid" : "Paid"}
                          className={b.paid ? "btn-ghost btn-sm" : "btn-quiet btn-sm"}
                        />
                      )}
                      <ActionButton
                        action={cancelRange.bind(null, slug, b.id)}
                        label="Cancel"
                        confirm="Cancel this booking?"
                        className="btn-ghost btn-sm text-red-700 hover:bg-red-50"
                      />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
