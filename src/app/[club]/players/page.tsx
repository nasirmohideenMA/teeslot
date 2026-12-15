import Link from "@/components/ui/Link";
import { isClubMember } from "@/lib/permissions";
import { clubMembers, requireMember } from "@/lib/data";
import { clubIndexes } from "@/lib/scores";
import { formatIndex } from "@/lib/handicap";
import { MoreLink, SearchBox, shownCount } from "@/components/ui/Search";

export default async function Players({
  params,
  searchParams,
}: {
  params: Promise<{ club: string }>;
  searchParams: Promise<{ q?: string; n?: string }>;
}) {
  const slug = (await params).club;
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().toLowerCase();
  const n = shownCount(sp.n);
  const { club } = await requireMember(slug);
  const [members, indexes] = await Promise.all([clubMembers(club.id), clubIndexes(club.id)]);
  const list = members
    .filter((m) => isClubMember(m) || indexes.has(m.id))
    .filter((m) => !q || m.name.toLowerCase().includes(q))
    .map((m) => ({ ...m, h: indexes.get(m.id) }))
    .sort((a, b) => (a.h?.index ?? 99) - (b.h?.index ?? 99) || a.name.localeCompare(b.name));

  return (
    <div className="mx-auto max-w-lg">
      <h1>Players</h1>
      <p className="muted mt-1">Handicap index, lowest first.</p>
      <div className="mt-4">
        <SearchBox q={sp.q ?? ""} />
      </div>
      <ul className="card mt-3 divide-y divide-line">
        {list.slice(0, n).map((m) => (
          <li key={m.id}>
            <Link href={`/${slug}/players/${m.id}`} className="flex min-h-14 items-center justify-between px-4 py-2 text-sm hover:bg-canvas">
              <span>
                <span className="font-medium">{m.name}</span>
                <span className="text-muted"> · {m.h ? `${m.h.rounds} round${m.h.rounds === 1 ? "" : "s"}` : "no rounds yet"}</span>
              </span>
              <span className="text-lg font-semibold">{formatIndex(m.h?.index ?? null)}</span>
            </Link>
          </li>
        ))}
        {!list.length && <li className="p-4 text-sm text-muted">No one found.</li>}
      </ul>
      <MoreLink
        shown={Math.min(n, list.length)}
        total={list.length}
        href={`/${slug}/players?${new URLSearchParams({ ...(sp.q ? { q: sp.q } : {}), n: String(n + 20) })}`}
      />
    </div>
  );
}
