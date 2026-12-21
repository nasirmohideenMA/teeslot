import Link from "@/components/ui/Link";
import { requirePermission } from "@/lib/data";
import { db } from "@/lib/db";
import { formatIndex } from "@/lib/handicap";
import GhinImport from "@/components/scores/GhinImport";

/** Secretary: bring in members' official GHIN indexes from the GHIN club report, until there is a live link. */
export default async function GhinPage({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const { club } = await requirePermission(slug, "scores");
  const list = await db()`
    select id, name, ghin_number, official_index::float8 as idx, to_char(official_index_on, 'DD Mon YYYY') as on_
    from members where club_id = ${club.id} and active and (official_index is not null or ghin_number is not null)
    order by official_index_on nulls first, name`;
  const withIndex = list.filter((m) => m.idx != null).length;

  return (
    <div className="mx-auto max-w-lg space-y-4">
      <Link href={`/${slug}/manage`} className="inline-flex min-h-11 items-center text-sm text-muted">← Manage</Link>
      <h1>Handicap Index (GHIN)</h1>
      <p className="muted">
        Paste or upload the club report from the GHIN admin portal, or any sheet with a name or member number, GHIN number and index.
        You check the matches before anything is saved.
      </p>
      <GhinImport slug={slug} />
      <details className="fold card px-4" data-testid="ghin-list">
        <summary>
          {withIndex} {withIndex === 1 ? "member has" : "members have"} a GHIN index
        </summary>
        <ul className="divide-y divide-line pb-2 text-sm">
          {list.map((m) => (
            <li key={m.id as string} className="flex justify-between gap-3 py-2">
              <Link href={`/${slug}/players/${m.id}`} className="min-w-0 truncate">
                {m.name as string}
                <span className="block text-xs text-muted">GHIN {(m.ghin_number as string) ?? "–"}</span>
              </Link>
              <span className="shrink-0 text-right">
                <strong>{m.idx != null ? formatIndex(m.idx as number) : "–"}</strong>
                <span className="block text-xs text-muted">{(m.on_ as string) ?? "no index yet"}</span>
              </span>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
