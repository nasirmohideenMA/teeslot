import Link from "next/link";
import { requirePermission } from "@/lib/data";
import { guestMonths, monthRows } from "@/lib/booking-data";
import { DAY_NAMES_LONG, summarize } from "@/lib/booking";
import { formatMoney } from "@/lib/billing";
import { formatTime } from "@/lib/time";

const monthName = (m: string) =>
  new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-IN", { timeZone: "UTC", month: "long", year: "numeric" });

function shift(month: string, n: number) {
  const d = new Date(`${month}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 7);
}

/** One page for the secretary: rounds, busiest times and guests for a month. */
export default async function Summary({
  params,
  searchParams,
}: {
  params: Promise<{ club: string }>;
  searchParams: Promise<{ month?: string }>;
}) {
  const slug = (await params).club;
  const { club, member, now } = await requirePermission(slug, "reports"); // committee: view only
  const admin = member.role === "admin";
  const sp = await searchParams;
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.month ?? "") ? sp.month! : now.date.slice(0, 7);
  const [rows, guests] = await Promise.all([monthRows(club.id, month), guestMonths(club.id, month)]);
  const s = summarize(rows);
  const maxHour = Math.max(1, ...s.byHour.map((h) => h.rounds));
  const maxDay = Math.max(1, ...s.byWeekday.map((d) => d.rounds));

  return (
    <div className="mx-auto max-w-2xl">
      <Link href={`/${slug}${admin ? "/admin" : "/manage"}`} className="inline-flex min-h-11 items-center text-sm text-muted">
        ← {admin ? "Club settings" : "Club at a glance"}
      </Link>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <h1 className="mr-auto">Monthly summary · {monthName(month)}</h1>
        <Link className="btn-quiet" href={`/${slug}/admin/summary?month=${shift(month, -1)}`}>‹ Prev</Link>
        <Link className="btn-quiet" href={`/${slug}/admin/summary?month=${shift(month, 1)}`}>Next ›</Link>
        <a className="btn-quiet" href={`/${slug}/admin/summary/export?month=${month}`}>Download CSV</a>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Rounds played" value={s.rounds} />
        <Stat label="Bookings" value={s.bookings} />
        <Stat label="Guests" value={s.guests} />
        <Stat label="Guest fees" value={formatMoney(s.guestFees)} />
      </div>
      <p className="mt-2 text-xs text-neutral-500">Rounds count every player in bookings that were not cancelled, less no-shows. Fees include GST.</p>

      <div className="mt-6 grid gap-6 sm:grid-cols-2">
        <section>
          <h2 className="font-semibold">Busiest hours</h2>
          <ul className="mt-2 space-y-1 text-sm">
            {s.byHour.map((h) => (
              <Bar key={h.hour} label={formatTime(`${String(h.hour).padStart(2, "0")}:00`)} value={h.rounds} max={maxHour} />
            ))}
            {!s.byHour.length && <li className="text-neutral-500">No rounds this month.</li>}
          </ul>
        </section>
        <section>
          <h2 className="font-semibold">Busiest days</h2>
          <ul className="mt-2 space-y-1 text-sm">
            {s.byWeekday.map((d) => (
              <Bar key={d.day} label={DAY_NAMES_LONG[d.day]} value={d.rounds} max={maxDay} />
            ))}
          </ul>
        </section>
      </div>

      <h2 className="mt-6 font-semibold">Guests by month</h2>
      <table className="card mt-2 w-full text-sm">
        <thead>
          <tr className="text-left text-neutral-500">
            <th className="p-2 font-medium">Month</th>
            <th className="p-2 text-right font-medium">Guests</th>
            <th className="p-2 text-right font-medium">Guest fees</th>
          </tr>
        </thead>
        <tbody>
          {guests.map((g) => (
            <tr key={g.month} className="border-t border-neutral-100">
              <td className="p-2">{monthName(g.month)}</td>
              <td className="p-2 text-right">{g.guests}</td>
              <td className="p-2 text-right">{formatMoney(g.fees)}</td>
            </tr>
          ))}
          {!guests.length && (
            <tr>
              <td colSpan={3} className="p-2 text-neutral-500">No guests in the last 12 months.</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="card p-3">
      <div className="text-xs text-neutral-500">{label}</div>
      <div className="text-xl font-semibold">{value}</div>
    </div>
  );
}

function Bar({ label, value, max }: { label: string; value: number; max: number }) {
  return (
    <li className="flex items-center gap-2">
      <span className="w-24 shrink-0 text-neutral-600">{label}</span>
      <span className="h-4 rounded bg-brand" style={{ width: `${Math.max(2, (value / max) * 100)}%`, maxWidth: "60%" }} />
      <span className="tabular-nums">{value}</span>
    </li>
  );
}
