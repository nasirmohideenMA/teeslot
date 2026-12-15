import Link from "@/components/ui/Link";
import { SearchBox, shownCount } from "@/components/ui/Search";
import { requireMember } from "@/lib/data";
import { db } from "@/lib/db";
import Avatar from "@/components/booking/Avatar";

/** Members' directory: name and photo for everyone, mobile number only if the member chose to show it. */
export default async function Directory({
  params,
  searchParams,
}: {
  params: Promise<{ club: string }>;
  searchParams: Promise<{ q?: string; n?: string }>;
}) {
  const slug = (await params).club;
  const { club } = await requireMember(slug);
  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const n = shownCount(sp.n);
  const rows = await db()`
    select id, name, category, photo, case when show_phone then phone end as phone from members
    where club_id = ${club.id} and active and (role = 'member' or lower(category) <> 'staff')
      ${q ? db()`and name ilike ${"%" + q.replace(/[%_\\]/g, "\\$&") + "%"}` : db()``}
    order by name limit ${n + 1}`;
  const more = rows.length > n;
  const shown = rows.slice(0, n);
  return (
    <div className="mx-auto max-w-lg">
      <h1>Members</h1>
      <div className="mt-4">
        <SearchBox q={q} />
      </div>
      <ul className="card mt-3 divide-y divide-line">
        {shown.map((m) => (
          <li key={m.id} className="flex min-h-14 items-center gap-3 px-4 py-2">
            <Avatar name={m.name} photo={m.photo} />
            <div className="min-w-0 flex-1">
              <div className="truncate font-medium">{m.name}</div>
              <div className="text-xs text-muted">{m.category}</div>
            </div>
            {m.phone && (
              <a href={`tel:${m.phone}`} className="flex min-h-11 items-center text-sm text-brand underline">{m.phone}</a>
            )}
          </li>
        ))}
        {!rows.length && <li className="p-4 text-sm text-muted">No members found.</li>}
      </ul>
      {more && (
        <div className="mt-3 flex items-center justify-between gap-3 px-1 text-sm text-muted">
          <span>First {n} shown. Search to find others.</span>
          <Link href={`/${slug}/directory?${new URLSearchParams({ ...(q ? { q } : {}), n: String(n + 20) })}`} className="btn-quiet">
            Show more
          </Link>
        </div>
      )}
    </div>
  );
}
