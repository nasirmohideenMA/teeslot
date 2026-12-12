import Link from "next/link";
import { requirePermission } from "@/lib/data";
import { daySheet } from "@/lib/booking-data";
import { formatDate, formatTime } from "@/lib/time";
import PrintButton from "@/components/billing/PrintButton";

/** The day's tee sheet on paper, for the desk in case the internet goes down. */
export default async function PrintSheet({
  params,
  searchParams,
}: {
  params: Promise<{ club: string }>;
  searchParams: Promise<{ date?: string }>;
}) {
  const slug = (await params).club;
  const { club, now } = await requirePermission(slug, "teesheet");
  const sp = await searchParams;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(sp.date ?? "") ? sp.date! : now.date;
  const lines = await daySheet(club, date);
  const used = lines.filter((l) => l.players || l.note);

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2 print:hidden">
        <Link href={`/${slug}/staff?date=${date}`} className="mr-auto text-sm text-neutral-600">← Tee sheet</Link>
        <a className="btn-quiet" href={`/${slug}/staff/export?date=${date}`}>Download CSV</a>
        <PrintButton />
      </div>
      <h1 className="text-xl font-semibold">
        {club.name} · Tee sheet · {formatDate(date, "long")}
      </h1>
      <p className="text-sm text-neutral-600">
        Printed {formatDate(now.date)} {formatTime(`${String(Math.floor(now.minutes / 60)).padStart(2, "0")}:${String(now.minutes % 60).padStart(2, "0")}`)}.
        {" "}{used.filter((l) => l.players).length} bookings. Empty tee times are left out.
      </p>
      <table className="mt-3 w-full border-collapse text-sm">
        <thead>
          <tr className="border-b-2 border-neutral-800 text-left">
            <th className="py-1 pr-2">Time</th>
            <th className="py-1 pr-2">Hole</th>
            <th className="py-1 pr-2">Players</th>
            <th className="py-1 pr-2">Holes</th>
            <th className="py-1 pr-2">Buggy / caddie</th>
            <th className="py-1 pr-2">Note</th>
            <th className="w-16 py-1">Arrived</th>
          </tr>
        </thead>
        <tbody>
          {used.map((l) => (
            <tr key={`${l.time}${l.tee}`} className="border-b border-neutral-300 align-top">
              <td className="py-1.5 pr-2 font-medium">{formatTime(l.time)}</td>
              <td className="py-1.5 pr-2">{l.tee}</td>
              <td className="py-1.5 pr-2">{l.players}</td>
              <td className="py-1.5 pr-2">{l.holes}</td>
              <td className="py-1.5 pr-2">{[l.buggies ? `${l.buggies}B` : "", l.caddies ? `${l.caddies}C` : ""].filter(Boolean).join(" ")}</td>
              <td className="py-1.5 pr-2">{l.note}</td>
              <td className="py-1.5">{l.players ? "☐" : ""}</td>
            </tr>
          ))}
          {!used.length && (
            <tr>
              <td colSpan={7} className="py-3 text-neutral-500">No bookings this day.</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
