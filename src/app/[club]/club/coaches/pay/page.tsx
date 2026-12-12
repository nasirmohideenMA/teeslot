import Link from "next/link";
import { requirePermission } from "@/lib/data";
import { coachStatements } from "@/lib/extras-data";
import { monthLabel, shareLabel } from "@/lib/extras";
import { formatMoney } from "@/lib/billing";
import { formatDate, formatTime } from "@/lib/time";

const shift = (ym: string, n: number) => {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
};

export default async function CoachPay({
  params,
  searchParams,
}: {
  params: Promise<{ club: string }>;
  searchParams: Promise<{ month?: string }>;
}) {
  const slug = (await params).club;
  const sp = await searchParams;
  const { club, now } = await requirePermission(slug, "academy");
  const month = /^\d{4}-\d{2}$/.test(sp.month ?? "") ? sp.month! : now.date.slice(0, 7);
  const rows = await coachStatements(club, month, now.date);
  const total = rows.reduce((n, r) => n + r.pay.total, 0);

  return (
    <div className="mx-auto max-w-3xl">
      <Link href={`/${slug}/club/coaches`} className="text-sm text-neutral-600">← Coaches</Link>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">Coach pay · {monthLabel(month)}</h1>
        <div className="flex gap-2 text-sm">
          <Link href={`?month=${shift(month, -1)}`} className="btn-quiet">← {monthLabel(shift(month, -1))}</Link>
          {month < now.date.slice(0, 7) && <Link href={`?month=${shift(month, 1)}`} className="btn-quiet">{monthLabel(shift(month, 1))} →</Link>}
          <a href={`/${slug}/club/coaches/pay/export?month=${month}`} className="btn-quiet">Download CSV</a>
        </div>
      </div>
      <p className="mt-1 text-sm text-neutral-600">
        Lessons given{month === now.date.slice(0, 7) ? " so far" : ""} (including late cancellations that were charged), academy sessions taken, and fees
        billed for each coach&apos;s batches. Total to pay: <span className="font-semibold">{formatMoney(total)}</span>
      </p>
      {rows.length === 0 && <p className="mt-4 text-sm text-neutral-600">No coaches yet.</p>}
      {rows.map(({ coach: c, lessons, sessions, pay }) => (
        <section key={c.id} className="card mt-4 p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-semibold">{c.name}</h2>
            <span className="text-lg font-semibold">{formatMoney(pay.total)}</span>
          </div>
          <table className="mt-2 w-full text-sm">
            <tbody className="divide-y divide-neutral-100">
              <tr>
                <td className="py-1.5">Lessons: {pay.lessons} (fees {formatMoney(pay.lessonFees)}) · share {shareLabel(c.pay_mode, c.lesson_share, "lesson")}</td>
                <td className="py-1.5 text-right">{formatMoney(pay.lessonPay)}</td>
              </tr>
              <tr>
                <td className="py-1.5">
                  Academy: {pay.sessions} sessions, fees billed {formatMoney(pay.academyFees)} · share {shareLabel(c.session_mode, c.session_share, "session")}
                </td>
                <td className="py-1.5 text-right">{formatMoney(pay.sessionPay)}</td>
              </tr>
            </tbody>
          </table>
          {(lessons.length > 0 || sessions.length > 0) && (
            <details className="mt-2 text-sm">
              <summary className="cursor-pointer text-brand">Details</summary>
              <ul className="mt-1 text-neutral-600">
                {lessons.map((l, i) => (
                  <li key={`l${i}`}>
                    {formatDate(l.date)} {formatTime(l.time)} · lesson · {l.client} · {formatMoney(l.fee)}
                    {l.status === "cancelled" ? " (late cancellation)" : ""}
                  </li>
                ))}
                {sessions.map((s, i) => (
                  <li key={`s${i}`}>{formatDate(s.date)} · academy · {s.batch}</li>
                ))}
              </ul>
            </details>
          )}
        </section>
      ))}
    </div>
  );
}
