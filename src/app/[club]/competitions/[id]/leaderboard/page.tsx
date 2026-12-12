import Link from "next/link";
import { notFound } from "next/navigation";
import { requireMember } from "@/lib/data";
import { compBoard, getCompetition } from "@/lib/tournaments";
import { formatName, VIEW_LABEL, viewsFor, type View } from "@/lib/tournament";
import { formatDate } from "@/lib/time";
import Leaderboard from "@/components/competitions/Leaderboard";
import AutoRefresh from "@/components/competitions/AutoRefresh";
import Sponsor from "@/components/competitions/Sponsor";

export default async function LeaderboardPage({
  params,
  searchParams,
}: {
  params: Promise<{ club: string; id: string }>;
  searchParams: Promise<{ view?: string; div?: string }>;
}) {
  const { club: slug, id } = await params;
  const sp = await searchParams;
  const { club, member } = await requireMember(slug);
  const comp = await getCompetition(club.id, id);
  if (!comp || comp.format === "matchplay") notFound();
  const { field, entries } = await compBoard(comp);
  const views = viewsFor(comp.format, comp.scoring);
  const view: View = views.includes(sp.view as View) ? (sp.view as View) : views[0];
  const divs = comp.divisions.map((d) => d.name);
  const div = sp.div && divs.includes(sp.div) ? sp.div : null;
  const mine = entries.filter((e) => e.member_id === member.id).map((e) => e.id);
  const base = `/${slug}/competitions/${comp.id}`;
  const q = (v: View, d: string | null) => `${base}/leaderboard?view=${v}${d ? `&div=${encodeURIComponent(d)}` : ""}`;
  const chip = (on: boolean) => `whitespace-nowrap rounded-md px-3 py-1.5 ${on ? "bg-brand text-white" : "text-neutral-700"}`;

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      {!comp.results_published && <AutoRefresh seconds={30} />}
      <Link href={base} className="text-sm text-neutral-600">← {comp.name}</Link>
      <div>
        <h1 className="text-xl font-semibold">{comp.results_published ? "Results" : "Live leaderboard"}</h1>
        <p className="text-sm text-neutral-600">
          {comp.name} · {formatDate(comp.play_date)} · {formatName(comp.format, comp.scoring, comp.team_size)}
          {!comp.results_published && " · updates by itself"}
        </p>
      </div>
      {(comp.sponsor_name || comp.has_logo) && <Sponsor base={base} name={comp.sponsor_name} logo={comp.has_logo} />}
      <div className="flex flex-wrap gap-2">
        <div className="inline-flex rounded-lg border border-neutral-200 bg-white p-1 text-sm">
          {views.map((v) => (
            <Link key={v} href={q(v, div)} className={chip(v === view)}>{VIEW_LABEL[v]}</Link>
          ))}
        </div>
        {divs.length > 0 && (
          <div className="inline-flex overflow-x-auto rounded-lg border border-neutral-200 bg-white p-1 text-sm">
            <Link href={q(view, null)} className={chip(!div)}>All</Link>
            {divs.map((d) => (
              <Link key={d} href={q(view, d)} className={chip(d === div)}>Div {d}</Link>
            ))}
          </div>
        )}
      </div>
      <div className="card overflow-hidden">
        <Leaderboard field={field} view={view} division={div} highlight={mine} />
      </div>
      <p className="text-xs text-neutral-500">
        Thru = holes played (F = finished). The number after a name is the handicap used. Ties on a full card are split by countback: best last 9, 6, 3, then last hole.
      </p>
    </div>
  );
}
