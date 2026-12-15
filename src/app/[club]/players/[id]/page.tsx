import Icon from "@/components/ui/Icon";
import Link from "@/components/ui/Link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireMember } from "@/lib/data";
import { handicapOf, teeMap } from "@/lib/scores";
import { formatIndex, stats } from "@/lib/handicap";
import RoundList from "@/components/scores/RoundList";
import OfficialIndexForm from "@/components/scores/OfficialIndexForm";
import { can } from "@/lib/permissions";

export default async function PlayerPage({ params }: { params: Promise<{ club: string; id: string }> }) {
  const { club: slug, id } = await params;
  const { club, member } = await requireMember(slug);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [p] = await db()`select id, name, category, ghin_number, official_index::float8 as official_index,
    to_char(official_index_on, 'DD Mon YYYY') as official_on from members where id = ${id} and club_id = ${club.id} and active`;
  if (!p) notFound();
  const tees = await teeMap(club.id);
  const history = await handicapOf(club.id, id, tees);
  const st = stats(history.rounds, tees);

  return (
    <div className="mx-auto max-w-2xl">
      <Link href={`/${slug}/players`} className="-ml-1 inline-flex min-h-11 items-center gap-1 text-sm text-muted hover:text-ink"><Icon name="back" className="size-4" />Players</Link>
      <div className="mt-2 flex items-end justify-between">
        <h1>{p.name as string}</h1>
        <div className="text-right">
          <div className="text-3xl font-semibold">{formatIndex(history.index)}</div>
          <div className="text-xs text-muted">Club handicap index</div>
        </div>
      </div>
      <p className="mt-1 text-sm text-muted">
        {st.rounds} attested round{st.rounds === 1 ? "" : "s"}
        {st.average18 != null && ` · average ${st.average18}`}
        {st.best18 && ` · best ${st.best18.gross}`}
      </p>
      {p.official_index != null && (
        <p className="mt-1 text-sm text-neutral-600">Official GHIN index {formatIndex(p.official_index as number)} · {p.official_on as string}</p>
      )}
      {can(member, "scores") && (
        <OfficialIndexForm slug={slug} memberId={id} ghin={p.ghin_number as string | null} index={p.official_index == null ? "" : formatIndex(p.official_index as number)} />
      )}
      <RoundList rounds={history.rounds} tees={tees} slug={slug} />
    </div>
  );
}
