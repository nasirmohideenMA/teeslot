import Link from "next/link";
import { clubMembers, requireMember } from "@/lib/data";
import { clubIndexes } from "@/lib/scores";
import { formatIndex } from "@/lib/handicap";

export default async function Players({
  params,
  searchParams,
}: {
  params: Promise<{ club: string }>;
  searchParams: Promise<{ q?: string }>;
}) {
  const slug = (await params).club;
  const q = ((await searchParams).q ?? "").trim().toLowerCase();
  const { club } = await requireMember(slug);
  const [members, indexes] = await Promise.all([clubMembers(club.id), clubIndexes(club.id)]);
  const list = members
    .filter((m) => m.role === "member" || indexes.has(m.id))
    .filter((m) => !q || m.name.toLowerCase().includes(q))
    .map((m) => ({ ...m, h: indexes.get(m.id) }))
    .sort((a, b) => (a.h?.index ?? 99) - (b.h?.index ?? 99) || a.name.localeCompare(b.name));

  return (
    <div className="mx-auto max-w-lg">
      <h1 className="text-xl font-semibold">Players</h1>
      <p className="text-sm text-neutral-600">Club handicap index of every member, lowest first.</p>
      <form className="mt-3">
        <input name="q" defaultValue={q} placeholder="Search by name" className="input" />
      </form>
      <ul className="card mt-3 divide-y divide-neutral-100">
        {list.map((m) => (
          <li key={m.id}>
            <Link href={`/${slug}/players/${m.id}`} className="flex items-center justify-between p-3 text-sm hover:bg-neutral-50">
              <span>
                <span className="font-medium">{m.name}</span>
                <span className="text-neutral-500"> · {m.h ? `${m.h.rounds} round${m.h.rounds === 1 ? "" : "s"}` : "no rounds yet"}</span>
              </span>
              <span className="text-lg font-semibold">{formatIndex(m.h?.index ?? null)}</span>
            </Link>
          </li>
        ))}
        {!list.length && <li className="p-3 text-sm text-neutral-500">No one found.</li>}
      </ul>
    </div>
  );
}
