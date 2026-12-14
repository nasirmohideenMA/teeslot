import { notFound } from "next/navigation";
import { getClubOr404 } from "@/lib/data";
import { db } from "@/lib/db";
import { compBoard, getCompetition, listCompetitions } from "@/lib/tournaments";
import { formatName, viewsFor } from "@/lib/tournament";
import { clubNow, formatDate } from "@/lib/time";
import Leaderboard from "@/components/competitions/Leaderboard";
import AutoRefresh from "@/components/competitions/AutoRefresh";
import TvFrame, { LiveTag, TvEmpty } from "@/components/competitions/TvFrame";

export const metadata = { robots: { index: false, follow: false } };

/** Big-screen leaderboard for the clubhouse TV. No sign-in: the long key in the link is the password. */
export default async function TvLeaderboard({
  params,
  searchParams,
}: {
  params: Promise<{ club: string }>;
  searchParams: Promise<{ key?: string; c?: string }>;
}) {
  const slug = (await params).club;
  const sp = await searchParams;
  const club = await getClubOr404(slug);
  const [row] = await db()`select key from tv_keys where club_id = ${club.id}`;
  // Either the competitions TV link or the clubhouse TV link (Club settings) opens it.
  if (!sp.key || (sp.key !== row?.key && sp.key !== club.tv_key)) notFound();

  const today = clubNow(club.timezone).date;
  const all = (await listCompetitions(club.id)).filter((c) => c.format !== "matchplay" && c.play_date <= today);
  const chosen = sp.c ? await getCompetition(club.id, sp.c) : null;
  const todays = all.filter((c) => c.play_date === today);
  const list = chosen ? [chosen] : todays.length ? todays : all.slice(-1);

  return (
    <TvFrame club={club} date={formatDate(today, "long")}>
      <AutoRefresh seconds={30} />
      <div className="min-h-0 flex-1 overflow-auto">
        {!list.length && <TvEmpty logo={club.logo} text="No competition today." />}
        {await Promise.all(
          list.map(async (comp) => {
            const { field } = await compBoard(comp);
            const [main, gross] = viewsFor(comp.format, comp.scoring);
            const divs = comp.divisions.length ? comp.divisions.map((d) => d.name) : [null];
            const base = `/${slug}/competitions/${comp.id}`;
            return (
              <section key={comp.id} className="mb-[4vh] last:mb-0">
                <div className="mb-[1.8vh] flex items-center gap-[2.4vh] px-[0.5vh]">
                  {comp.has_logo && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={`${base}/logo`} alt="" className="h-[8vh] w-auto rounded-[1.2vh] border border-line bg-white p-[0.6vh]" />
                  )}
                  <div className="min-w-0">
                    <h2 className="truncate text-[3.8vh] leading-tight font-semibold tracking-tight">{comp.name}</h2>
                    <p className="text-[2.4vh] text-muted">
                      {formatDate(comp.play_date, "long")} · {formatName(comp.format, comp.scoring, comp.team_size)}
                      {comp.sponsor_name && ` · sponsored by ${comp.sponsor_name}`}
                    </p>
                  </div>
                  <div className="ml-auto">
                    {comp.results_published ? (
                      <span className="inline-flex rounded-full bg-brand px-[1.8vh] py-[0.7vh] text-[2.2vh] font-semibold text-white">Final results</span>
                    ) : comp.play_date === today ? (
                      <LiveTag label="Live · updates every 30 seconds" />
                    ) : null}
                  </div>
                </div>
                <div className="grid gap-[3vh]" style={{ gridTemplateColumns: `repeat(${Math.min(divs.length + 1, 3)}, minmax(0, 1fr))` }}>
                  {divs.map((d) => (
                    <div key={d ?? "all"} className="card px-[2.4vh] py-[2vh]">
                      {d && <h3 className="mb-[0.8vh] text-[2.6vh] font-semibold">Division {d}</h3>}
                      <Leaderboard field={field} view={main} division={d} big compact limit={15} />
                    </div>
                  ))}
                  <div className="card px-[2.4vh] py-[2vh]">
                    <Leaderboard field={field} view={gross} big compact limit={15} />
                  </div>
                </div>
              </section>
            );
          }),
        )}
      </div>
    </TvFrame>
  );
}
