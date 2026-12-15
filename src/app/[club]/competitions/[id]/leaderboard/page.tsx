import Link from "@/components/ui/Link";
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

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      {!comp.results_published && <AutoRefresh seconds={30} />}
      <Link href={base} className="inline-flex min-h-11 items-center text-sm text-muted">← {comp.name}</Link>
      <div>
        <h1>{comp.results_published ? "Results" : "Live leaderboard"}</h1>
        <p className="text-sm text-muted">
          {comp.name} · {formatDate(comp.play_date)} · {formatName(comp.format, comp.scoring, comp.team_size)}
          {!comp.results_published && " · updates by itself"}
        </p>
      </div>
      {(comp.sponsor_name || comp.has_logo) && <Sponsor base={base} name={comp.sponsor_name} logo={comp.has_logo} />}
      <nav className="seg">
        {views.map((v) => (
          <Link key={v} href={q(v, div)} aria-current={v === view ? "page" : undefined}>
            {VIEW_LABEL[v]}
          </Link>
        ))}
      </nav>
      {divs.length > 0 && (
        <nav className="seg">
          <Link href={q(view, null)} aria-current={!div ? "page" : undefined}>
            All
          </Link>
          {divs.map((d) => (
            <Link key={d} href={q(view, d)} aria-current={d === div ? "page" : undefined}>
              Div {d}
            </Link>
          ))}
        </nav>
      )}
      <div className="card overflow-hidden">
        <Leaderboard field={field} view={view} division={div} highlight={mine} />
      </div>
      <p className="px-1 text-xs text-muted">
        Thru = holes played (F = finished). Ties: countback. Handicaps: {club.rules.handicapSource === "ghin" ? "GHIN index where entered, else club handicap" : "club handicap"}.
      </p>
    </div>
  );
}
