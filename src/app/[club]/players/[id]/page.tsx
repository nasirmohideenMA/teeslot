import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireMember } from "@/lib/data";
import { handicapOf, teeMap } from "@/lib/scores";
import { formatIndex, stats } from "@/lib/handicap";
import RoundList from "@/components/scores/RoundList";

export default async function PlayerPage({ params }: { params: Promise<{ club: string; id: string }> }) {
  const { club: slug, id } = await params;
  const { club } = await requireMember(slug);
  const [p] = await db()`select id, name, category from members where id = ${id} and club_id = ${club.id} and active`;
  if (!p) notFound();
  const tees = await teeMap(club.id);
  const history = await handicapOf(club.id, id, tees);
  const st = stats(history.rounds, tees);

  return (
    <div className="mx-auto max-w-2xl">
      <Link href={`/${slug}/players`} className="text-sm text-neutral-600">← Players</Link>
      <div className="mt-2 flex items-end justify-between">
        <h1 className="text-xl font-semibold">{p.name as string}</h1>
        <div className="text-right">
          <div className="text-3xl font-semibold">{formatIndex(history.index)}</div>
          <div className="text-xs text-neutral-500">Club handicap index</div>
        </div>
      </div>
      <p className="mt-1 text-sm text-neutral-600">
        {st.rounds} confirmed round{st.rounds === 1 ? "" : "s"}
        {st.average18 != null && ` · average ${st.average18}`}
        {st.best18 && ` · best ${st.best18.gross}`}
      </p>
      <RoundList rounds={history.rounds} tees={tees} />
    </div>
  );
}
