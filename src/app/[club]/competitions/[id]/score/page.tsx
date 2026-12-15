import Link from "@/components/ui/Link";
import { notFound } from "next/navigation";
import { requireMember } from "@/lib/data";
import { can } from "@/lib/permissions";
import { compBoard, compCards, compGroups, getCompetition } from "@/lib/tournaments";
import { holeOrder } from "@/lib/tournament";
import { strokesOnHole } from "@/lib/handicap";
import { clubNow, formatDate, formatTime } from "@/lib/time";
import ScoreEntry, { type ScoreRow } from "@/components/competitions/ScoreEntry";
import ConfirmCard from "@/components/competitions/ConfirmCard";

export default async function ScorePage({
  params,
  searchParams,
}: {
  params: Promise<{ club: string; id: string }>;
  searchParams: Promise<{ group?: string }>;
}) {
  const { club: slug, id } = await params;
  const { club, member } = await requireMember(slug);
  const comp = await getCompetition(club.id, id);
  if (!comp || comp.format === "matchplay") notFound();
  const staff = can(member, "tournaments");
  const base = `/${slug}/competitions/${comp.id}`;
  const [{ tee, field, entries }, groups, cards] = await Promise.all([compBoard(comp), compGroups(comp.id), compCards(comp.id)]);
  const mine = entries.find((e) => e.member_id === member.id && e.status === "entered");
  const asked = Number((await searchParams).group);
  const groupNo = staff && asked ? asked : mine?.group_no;
  const group = groups.find((g) => g.group_no === groupNo);

  const back = <Link href={base} className="inline-flex min-h-11 items-center text-sm text-muted">← {comp.name}</Link>;
  if (comp.results_published)
    return (
      <div className="mx-auto max-w-lg space-y-2">
        {back}
        <p>Results are published, so scoring is closed.</p>
      </div>
    );
  if (comp.play_date > clubNow(club.timezone).date)
    return (
      <div className="mx-auto max-w-lg space-y-2">
        {back}
        <p>Scoring opens on {formatDate(comp.play_date, "long")}.</p>
      </div>
    );
  if (!tee) return <div className="mx-auto max-w-lg">{back}<p className="mt-2">The tees for this competition are not set yet.</p></div>;

  if (!group || (!staff && !comp.draw_published)) {
    return (
      <div className="mx-auto max-w-lg space-y-3">
        {back}
        <h1>Enter scores</h1>
        {staff ? (
          groups.length ? (
            <ul className="list">
              {groups.map((g) => (
                <li key={g.id}>
                  <Link href={`${base}/score?group=${g.group_no}`} className="row items-start text-sm">
                    <div className="w-20 shrink-0">
                      <div className="font-semibold whitespace-nowrap text-brand tabular-nums">{formatTime(g.tee_time)}</div>
                      <div className="text-xs text-muted">Group {g.group_no} · hole {g.start_hole}</div>
                    </div>
                    <span className="min-w-0 flex-1 leading-relaxed">
                      {entries.filter((e) => e.group_no === g.group_no && e.status === "entered").map((e) => e.name).join(", ")}
                    </span>
                    <span className="shrink-0 self-center font-medium text-brand">Score ›</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty">Make the draw first.</p>
          )
        ) : (
          <p className="empty">You are not in a group for this competition yet.</p>
        )}
      </div>
    );
  }

  const inGroup = entries.filter((e) => e.group_no === group.group_no && e.status === "entered");
  const ids = new Set(inGroup.map((e) => e.id));
  const competitors = field.filter((c) => c.entryIds.some((x) => ids.has(x)));
  // A scramble team plays one ball, so it gets one line. Everyone else has their own line.
  const rows: ScoreRow[] =
    comp.format === "scramble"
      ? competitors.map((c) => ({ entryId: c.id, name: c.name, hcp: c.hcp, strokes: tee.stroke_index.map((s) => strokesOnHole(c.hcp, s)) }))
      : competitors.flatMap((c) =>
          c.entryIds
            .filter((x) => ids.has(x))
            .map((eid) => {
              const hcp = c.hcps[eid];
              return {
                entryId: eid,
                name: inGroup.find((e) => e.id === eid)!.name,
                hcp,
                strokes: tee.stroke_index.map((s) => strokesOnHole(hcp, s)),
              };
            }),
        );
  const initial = Object.fromEntries(rows.map((r) => [r.entryId, cards.get(r.entryId) ?? Array(18).fill(null)]));

  return (
    <div className="mx-auto max-w-lg space-y-3">
      {back}
      <div className="flex items-baseline justify-between gap-2">
        <h1>Group {group.group_no} scores</h1>
        <Link href={`${base}/leaderboard`} className="text-sm text-brand underline">Leaderboard</Link>
      </div>
      <p className="text-sm text-muted">
        Tap + or − for each player, then save the hole.
      </p>
      <ScoreEntry
        slug={slug}
        compId={comp.id}
        groupNo={group.group_no}
        rows={rows}
        par={tee.par}
        si={tee.stroke_index}
        order={holeOrder(group.start_hole)}
        initial={initial}
      />
      {comp.format === "individual" && (
        <section>
          <h2 className="section-title">Cards</h2>
          <p className="muted -mt-1 mb-2">A marker in the group attests each finished card. Only attested cards count for handicaps.</p>
          <ul className="list" data-testid="cards">
            {inGroup.map((e) => {
              const c = cards.get(e.id) ?? [];
              const done = c.filter((x) => x != null).length === 18;
              const add = (a: number, b: number) => c.slice(a, b).reduce<number>((n, x) => n + (x ?? 0), 0);
              return (
                <li key={e.id} className="row justify-between">
                  <span className="min-w-0 truncate">
                    {e.name}
                    {done && (
                      <span className="block text-xs text-muted tabular-nums" data-testid="card-out-in">
                        Out {add(0, 9)} · In {add(9, 18)} · Total {add(0, 18)}
                      </span>
                    )}
                  </span>
                  {e.card_confirmed_by ? (
                    <span className="text-sm font-medium text-brand">Attested by {e.card_confirmed_name?.split(" ")[0]}</span>
                  ) : !done ? (
                    <span className="text-sm text-muted">Playing</span>
                  ) : e.member_id === member.id ? (
                    <span className="text-sm text-amber-700">Waiting for your marker</span>
                  ) : (
                    <ConfirmCard slug={slug} compId={comp.id} entryId={e.id} />
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
