import { compBoard, listCompetitions } from "@/lib/tournaments";
import { VIEW_LABEL, viewsFor } from "@/lib/tournament";
import Leaderboard from "@/components/competitions/Leaderboard";
import { notFound } from "next/navigation";
import { dayBookings, getClubOr404 } from "@/lib/data";
import { minutesUntil } from "@/lib/rules";
import { clubNow, formatDate, formatTime } from "@/lib/time";
import AutoRefresh from "@/components/booking/AutoRefresh";
import TvFrame, { LiveTag, TvEmpty } from "@/components/competitions/TvFrame";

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
    .slice(0, 7); // as many as read comfortably from across the room

  const view = comp ? viewsFor(comp.format, comp.scoring)[0] : null;

  return (
    <TvFrame club={club} date={formatDate(now.date, "long")}>
      <AutoRefresh seconds={60} />
      <div className="grid min-h-0 flex-1 grid-cols-[1.5fr_1fr] gap-[3vh]">
        <section className="flex min-h-0 flex-col">
          <h2 className="mb-[1.6vh] px-[0.5vh] text-[2.2vh] font-semibold tracking-wide text-muted uppercase">Next on the tee</h2>
          {next.length === 0 ? (
            <div className="card flex flex-1 flex-col">
              <TvEmpty logo={club.logo} text="No more tee times today." />
            </div>
          ) : (
            <ul className="flex min-h-0 flex-col gap-[1.2vh] overflow-hidden">
              {next.map((b, i) => (
                <li
                  key={b.id}
                  className={`flex shrink-0 items-center gap-[2.4vh] rounded-[2vh] px-[2.6vh] py-[1.3vh] ${
                    i === 0 ? "bg-brand text-white shadow-lg shadow-brand/20" : "border border-line bg-white"
                  }`}
                >
                  <div className={`w-[19vh] shrink-0 text-[3.8vh] font-bold tracking-tight whitespace-nowrap tabular-nums ${i === 0 ? "" : "text-brand"}`}>
                    {formatTime(b.tee_time)}
                  </div>
                  <div
                    className={`shrink-0 rounded-full px-[1.4vh] py-[0.4vh] text-[2vh] font-semibold whitespace-nowrap ${
                      i === 0 ? "bg-white/20" : "bg-brand-soft text-brand"
                    }`}
                  >
                    Hole {b.start_tee}
                  </div>
                  <ul className="grid min-w-0 flex-1 grid-cols-2 gap-x-[2.4vh] text-[2.5vh] leading-snug font-medium">
                    {b.players.map((p, j) => (
                      <li key={j} className="truncate">
                        {p.name}
                      </li>
                    ))}
                  </ul>
                  {b.status === "checked_in" && (
                    <div
                      title="Checked in"
                      className={`flex shrink-0 items-center gap-[0.8vh] text-[2vh] font-semibold ${i === 0 ? "text-white/85" : "text-brand"}`}
                    >
                      <svg viewBox="0 0 20 20" fill="currentColor" className="size-[2.6vh]" aria-hidden>
                        <path fillRule="evenodd" d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm3.86-9.86a.75.75 0 0 0-1.22-.88l-3.24 4.5-1.6-1.6a.75.75 0 1 0-1.06 1.06l2.2 2.2a.75.75 0 0 0 1.14-.09l3.78-5.19Z" clipRule="evenodd" />
                      </svg>
                      In
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
        {/* Live leaderboard of today's competition (stroke play, Stableford and team formats). */}
        <section id="tv-leaderboard" className="card flex min-h-0 flex-col overflow-hidden p-[3vh]">
          {comp && board && view ? (
            <>
              <div className="mb-[2vh] flex items-start justify-between gap-[2vh]">
                <div className="min-w-0">
                  <h2 className="truncate text-[3.6vh] leading-tight font-semibold tracking-tight">{comp.name}</h2>
                  <p className="text-[2.2vh] text-muted">{VIEW_LABEL[view]}</p>
                </div>
                {comp.results_published ? (
                  <span className="shrink-0 rounded-full bg-brand px-[1.6vh] py-[0.6vh] text-[2vh] font-semibold text-white">Final results</span>
                ) : (
                  <LiveTag />
                )}
              </div>
              <Leaderboard field={board} view={view} big limit={10} />
            </>
          ) : (
            <>
              <h2 className="text-[2.2vh] font-semibold tracking-wide text-muted uppercase">Leaderboard</h2>
              <TvEmpty logo={null} text="No competition today." />
            </>
          )}
        </section>
      </div>
    </TvFrame>
  );
}
