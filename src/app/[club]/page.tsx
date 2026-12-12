import Link from "next/link";
import { requireMember, dayBookings, dayBlocks } from "@/lib/data";
import { bookableDates, blockFor, minutesUntil, slotTimes } from "@/lib/rules";
import { formatDate, formatTime } from "@/lib/time";
import { bookingBlock } from "@/lib/ledger";
import { listNotices } from "@/lib/extras-data";
import { sortNotices } from "@/lib/extras";
import NoticeCard from "@/components/extras/NoticeCard";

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
  const date = sp.date && dates.includes(sp.date) ? sp.date : dates[0];
  const tee = sp.tee && rules.startTees.includes(sp.tee) ? sp.tee : rules.startTees[0];

  const [bookings, blocks, blocked, allNotices] = await Promise.all([
    dayBookings(club.id, date),
    dayBlocks(club.id, date),
    bookingBlock(club, member, now.date),
    listNotices(club.id),
  ]);
  const notices = sortNotices(allNotices, now.date);
  const byTime = new Map(bookings.filter((b) => b.start_tee === tee).map((b) => [b.tee_time, b]));
  const times = slotTimes(rules, date).filter((t) => minutesUntil(now, date, t) > 0);
  const q = (d: string, t: string) => `/${slug}?date=${d}&tee=${t}`;

  return (
    <div className="mx-auto max-w-lg">
      {notices.length > 0 && (
        <div className="mb-5 space-y-2">
          {notices.slice(0, 2).map((n) => (
            <Link key={n.id} href={`/${slug}/club/notices`} className="block">
              <NoticeCard slug={slug} n={n} compact />
            </Link>
          ))}
          {notices.length > 2 && (
            <Link href={`/${slug}/club/notices`} className="block text-right text-sm text-brand">
              All {notices.length} notices →
            </Link>
          )}
        </div>
      )}
      <h1 className="text-xl font-semibold">Book a tee time</h1>
      {blocked && (
        <Link href={`/${slug}/account`} className="mt-3 block rounded-lg bg-red-50 p-3 text-sm text-red-700">
          {blocked} Booking is paused until it is paid. <span className="underline">Go to My account</span>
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
              className={`flex min-w-16 flex-col items-center rounded-xl border px-3 py-2 text-sm ${on ? "border-brand bg-brand text-white" : "border-neutral-200 bg-white"}`}
            >
              <span className={on ? "text-white/80" : "text-neutral-500"}>{d === now.date ? "Today" : wd}</span>
              <span className="font-medium">{rest ?? wd}</span>
            </Link>
          );
        })}
      </div>

      {rules.startTees.length > 1 && (
        <div className="mt-4 inline-flex rounded-lg border border-neutral-200 bg-white p-1 text-sm">
          {rules.startTees.map((t) => (
            <Link
              key={t}
              href={q(date, t)}
              className={`rounded-md px-4 py-1.5 ${t === tee ? "bg-brand text-white" : "text-neutral-700"}`}
            >
              Hole {t} start
            </Link>
          ))}
        </div>
      )}

      {times.length === 0 ? (
        <p className="mt-6 text-neutral-600">No more tee times today. Pick another day.</p>
      ) : (
        <ul className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-4">
          {times.map((t) => {
            const b = byTime.get(t);
            const block = blockFor(blocks, t, tee);
            const mine = b?.players.some((p) => p.member_id === member.id);
            if (mine)
              return (
                <li key={t}>
                  <Link href={`/${slug}/bookings/${b!.id}`} className="block rounded-lg border-2 border-brand bg-white p-2 text-center">
                    <div className="font-medium">{formatTime(t)}</div>
                    <div className="text-xs text-brand">Your booking</div>
                  </Link>
                </li>
              );
            if (b || block)
              return (
                <li key={t} className="rounded-lg bg-neutral-100 p-2 text-center text-neutral-400">
                  <div className="font-medium">{formatTime(t)}</div>
                  <div className="truncate text-xs">{block ? block.reason : "Booked"}</div>
                </li>
              );
            return (
              <li key={t}>
                <Link
                  href={`/${slug}/book?date=${date}&time=${t}&tee=${tee}`}
                  className="block rounded-lg border border-neutral-200 bg-white p-2 text-center hover:border-brand"
                >
                  <div className="font-medium">{formatTime(t)}</div>
                  <div className="text-xs text-neutral-500">Free</div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
