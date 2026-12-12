import Link from "next/link";
import { notFound } from "next/navigation";
import { requireMember } from "@/lib/data";
import { can } from "@/lib/permissions";
import { compBoard, compCards, compGroups, getCompetition } from "@/lib/tournaments";
import { holeOrder } from "@/lib/tournament";
import { strokesOnHole } from "@/lib/handicap";
import { formatTime } from "@/lib/time";
import ScoreEntry, { type ScoreRow } from "@/components/competitions/ScoreEntry";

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

  const back = <Link href={base} className="text-sm text-neutral-600">← {comp.name}</Link>;
  if (comp.results_published)
    return (
      <div className="mx-auto max-w-lg space-y-2">
        {back}
        <p>Results are published, so scoring is closed.</p>
      </div>
    );
  if (!tee) return <div className="mx-auto max-w-lg">{back}<p className="mt-2">The tees for this competition are not set yet.</p></div>;

  if (!group || (!staff && !comp.draw_published)) {
    return (
      <div className="mx-auto max-w-lg space-y-3">
        {back}
        <h1 className="text-xl font-semibold">Enter scores</h1>
        {staff ? (
          groups.length ? (
            <ul className="card divide-y divide-neutral-100">
              {groups.map((g) => (
                <li key={g.id}>
                  <Link href={`${base}/score?group=${g.group_no}`} className="flex justify-between gap-2 p-3 text-sm">
                    <span>
                      <strong>Group {g.group_no}</strong> · {formatTime(g.tee_time)}, hole {g.start_hole}
                      <span className="block text-neutral-500">
                        {entries.filter((e) => e.group_no === g.group_no && e.status === "entered").map((e) => e.name).join(", ")}
                      </span>
                    </span>
                    <span className="text-brand">Score ›</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-neutral-600">Make the draw first.</p>
          )
        ) : (
          <p className="text-neutral-600">You are not in a group for this competition yet.</p>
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
        <h1 className="text-xl font-semibold">Group {group.group_no} scores</h1>
        <Link href={`${base}/leaderboard`} className="text-sm text-brand underline">Leaderboard</Link>
      </div>
      <p className="text-sm text-neutral-600">
        One phone scores the whole group. Tap + or − for each player, then save the hole. Strokes are the real number taken; the app works out net
        {comp.scoring === "stableford" ? " and points" : ""}.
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
    </div>
  );
}
