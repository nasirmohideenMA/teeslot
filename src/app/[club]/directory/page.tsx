import { requireMember } from "@/lib/data";
import { db } from "@/lib/db";
import Avatar from "@/components/booking/Avatar";

/** Members' directory: name and photo for everyone, mobile number only if the member chose to show it. */
export default async function Directory({
  params,
  searchParams,
}: {
  params: Promise<{ club: string }>;
  searchParams: Promise<{ q?: string }>;
}) {
  const slug = (await params).club;
  const { club } = await requireMember(slug);
  const q = ((await searchParams).q ?? "").trim();
  const rows = await db()`
    select id, name, category, photo, case when show_phone then phone end as phone from members
    where club_id = ${club.id} and active and role = 'member'
      ${q ? db()`and name ilike ${"%" + q.replace(/[%_\\]/g, "\\$&") + "%"}` : db()``}
    order by name limit 300`;
  return (
    <div className="mx-auto max-w-lg">
      <h1 className="text-xl font-semibold">Members</h1>
      <form className="mt-3 flex gap-2">
        <input name="q" defaultValue={q} className="input" placeholder="Search by name" aria-label="Search by name" />
        <button className="btn-quiet">Search</button>
      </form>
      <ul className="card mt-3 divide-y divide-neutral-100">
        {rows.map((m) => (
          <li key={m.id} className="flex items-center gap-3 p-3">
            <Avatar name={m.name} photo={m.photo} />
            <div className="min-w-0 flex-1">
              <div className="truncate font-medium">{m.name}</div>
              <div className="text-xs text-neutral-500">{m.category}</div>
            </div>
            {m.phone && (
              <a href={`tel:${m.phone}`} className="text-sm text-brand underline">{m.phone}</a>
            )}
          </li>
        ))}
        {!rows.length && <li className="p-3 text-sm text-neutral-500">No members found.</li>}
      </ul>
    </div>
  );
}
