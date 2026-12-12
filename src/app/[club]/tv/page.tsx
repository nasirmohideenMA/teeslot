import { compBoard, listCompetitions } from "@/lib/tournaments";
import { VIEW_LABEL, viewsFor } from "@/lib/tournament";
import Leaderboard from "@/components/competitions/Leaderboard";
import { notFound } from "next/navigation";
import { dayBookings, getClubOr404 } from "@/lib/data";
import { minutesUntil } from "@/lib/rules";
import { clubNow, formatDate, formatTime } from "@/lib/time";
import AutoRefresh from "@/components/booking/AutoRefresh";
import Clock from "@/components/booking/Clock";

export const metadata = { robots: { index: false, follow: false } };

/** Clubhouse TV: next groups to tee off. No sign-in; the long key in the link is the protection. */
export default async function TvPage({
  params,
  searchParams,
}: {
  params: Promise<{ club: string }>;
  searchParams: Promise<{ key?: string }>;
}) {
  const slug = (await params).club;
  const club = await getClubOr404(slug);
  const { key } = await searchParams;
  if (!key || key !== club.tv_key) notFound();
  const now = clubNow(club.timezone);
  const comp = (await listCompetitions(club.id)).find((c) => c.format !== "matchplay" && c.play_date === now.date) ?? null;
  const board = comp ? (await compBoard(comp)).field : null;
  const next = (await dayBookings(club.id, now.date))
    .filter((b) => minutesUntil(now, b.play_date, b.tee_time) > -10)
    .slice(0, 10);

  return (
    <div className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-neutral-950 p-8 text-white" style={{ ["--brand" as string]: club.brand_color }}>
      <AutoRefresh seconds={60} />
      <header className="flex items-end justify-between border-b border-white/20 pb-4">
        <div>
          <div className="text-4xl font-semibold">{club.name}</div>
          <div className="text-xl text-white/70">{formatDate(now.date, "long")}</div>
        </div>
        <div className="text-6xl font-semibold tabular-nums">
          <Clock timeZone={club.timezone} />
        </div>
      </header>
      <div className="mt-6 grid min-h-0 flex-1 grid-cols-3 gap-8">
        <section className="col-span-2 min-h-0">
          <h2 className="text-2xl font-semibold text-white/80">Next on the tee</h2>
          {next.length === 0 ? (
            <p className="mt-6 text-3xl text-white/60">No more tee times today.</p>
          ) : (
            <ul className="mt-4 space-y-3">
              {next.map((b, i) => (
                <li
                  key={b.id}
                  className={`flex items-center gap-6 rounded-xl px-5 py-3 ${i === 0 ? "bg-brand" : "bg-white/10"}`}
                >
                  <div className="w-48 shrink-0 whitespace-nowrap text-4xl font-semibold tabular-nums">{formatTime(b.tee_time)}</div>
                  <div className="w-28 shrink-0 text-2xl text-white/80">Hole {b.start_tee}</div>
                  <div className="flex-1 text-3xl">{b.players.map((p) => p.name).join(" · ")}</div>
                  {b.status === "checked_in" && <div className="text-xl text-green-300">Checked in</div>}
                </li>
              ))}
            </ul>
          )}
        </section>
        {/* Live leaderboard of today's competition (stroke play, Stableford and team formats). */}
        <section id="tv-leaderboard" className="min-h-0 overflow-hidden rounded-2xl bg-white/5 p-6">
          {comp && board ? (
            <>
              <h2 className="text-2xl font-semibold">{comp.name}</h2>
              <p className="mb-3 text-lg text-white/60">{VIEW_LABEL[viewsFor(comp.format, comp.scoring)[0]]}</p>
              <Leaderboard field={board} view={viewsFor(comp.format, comp.scoring)[0]} big limit={10} />
            </>
          ) : (
            <>
              <h2 className="text-2xl font-semibold text-white/80">Leaderboard</h2>
              <p className="mt-4 text-xl text-white/50">No competition today.</p>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
