import { notFound } from "next/navigation";
import { getClubOr404 } from "@/lib/data";
import { db } from "@/lib/db";
import { compBoard, getCompetition, listCompetitions } from "@/lib/tournaments";
import { formatName, VIEW_LABEL, viewsFor } from "@/lib/tournament";
import { clubNow, formatDate } from "@/lib/time";
import Leaderboard from "@/components/competitions/Leaderboard";
import AutoRefresh from "@/components/competitions/AutoRefresh";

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
    <div className="fixed inset-0 z-50 overflow-auto bg-neutral-950 p-8 text-white">
      <AutoRefresh seconds={30} />
      <div className="mb-6 flex items-baseline justify-between">
        <h1 className="text-4xl font-bold">{club.name}</h1>
        <span className="text-xl text-white/60">Updates every 30 seconds</span>
      </div>
      {!list.length && <p className="text-3xl text-white/70">No competition today.</p>}
      {await Promise.all(
        list.map(async (comp) => {
          const { field } = await compBoard(comp);
          const [main, gross] = viewsFor(comp.format, comp.scoring);
          const divs = comp.divisions.length ? comp.divisions.map((d) => d.name) : [null];
          const base = `/${slug}/competitions/${comp.id}`;
          return (
            <section key={comp.id} className="mb-10">
              <div className="mb-4 flex items-center gap-6">
                {comp.has_logo && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`${base}/logo`} alt="" className="h-16 w-auto rounded bg-white p-1" />
                )}
                <div>
                  <h2 className="text-3xl font-semibold">{comp.name}</h2>
                  <p className="text-xl text-white/60">
                    {formatDate(comp.play_date, "long")} · {formatName(comp.format, comp.scoring, comp.team_size)}
                    {comp.sponsor_name && ` · sponsored by ${comp.sponsor_name}`}
                    {comp.results_published && " · Final results"}
                  </p>
                </div>
              </div>
              <div className="grid gap-6" style={{ gridTemplateColumns: `repeat(${Math.min(divs.length + 1, 3)}, minmax(0, 1fr))` }}>
                {divs.map((d) => (
                  <div key={d ?? "all"} className="rounded-xl bg-white/5 p-4">
                    <h3 className="mb-2 text-2xl font-semibold text-white/80">{VIEW_LABEL[main]}{d && ` · Division ${d}`}</h3>
                    <Leaderboard field={field} view={main} division={d} big limit={15} />
                  </div>
                ))}
                <div className="rounded-xl bg-white/5 p-4">
                  <h3 className="mb-2 text-2xl font-semibold text-white/80">{VIEW_LABEL[gross]}</h3>
                  <Leaderboard field={field} view={gross} big limit={15} />
                </div>
              </div>
            </section>
          );
        }),
      )}
    </div>
  );
}
