import Link from "next/link";
import { requireMember } from "@/lib/data";
import { db } from "@/lib/db";
import { handleRequest } from "@/lib/booking-actions";

/** Members' requests: changes to name, mobile or category, and deletion of their data (DPDP Act). */
export default async function Requests({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const { club } = await requireMember(slug, ["admin"]);
  const rows = await db()`
    select r.id, r.kind, r.details, r.status, r.created_at::text as created_at, m.name, m.phone, m.category, h.name as handled_by
    from member_requests r join members m on m.id = r.member_id left join members h on h.id = r.handled_by
    where r.club_id = ${club.id} order by r.status = 'open' desc, r.created_at desc limit 100`;
  const date = (s: string) => new Date(s).toLocaleDateString("en-IN", { timeZone: club.timezone, dateStyle: "medium" });
  return (
    <div className="mx-auto max-w-2xl">
      <Link href={`/${slug}/admin`} className="text-sm text-neutral-600">← Club settings</Link>
      <h1 className="mt-2 text-xl font-semibold">Member requests</h1>
      <p className="mt-1 text-sm text-neutral-600">
        Change requests: update the member list (paste the corrected line in Members), then mark done. Deletion requests: &quot;Delete
        data&quot; deactivates the member and removes their name, mobile, email and photo. Bills and payments are kept, as the law requires.
      </p>
      <ul className="card mt-4 divide-y divide-neutral-100">
        {rows.map((r) => (
          <li key={r.id} className={`p-3 text-sm ${r.status === "open" ? "" : "text-neutral-500"}`}>
            <div className="flex flex-wrap justify-between gap-2">
              <span className="font-medium">
                {r.kind === "delete" ? "Delete my data" : "Change my details"} · {r.name}
              </span>
              <span className="text-xs">{date(r.created_at)}</span>
            </div>
            <div className="text-neutral-600">
              {r.phone} · {r.category}
              {r.kind === "change" ? ` · "${r.details}"` : ""}
            </div>
            {r.status === "open" ? (
              <div className="mt-2 flex gap-2">
                {r.kind === "delete" ? (
                  <form action={handleRequest.bind(null, slug, r.id, "anonymise")}>
                    <button className="btn">Delete data</button>
                  </form>
                ) : (
                  <form action={handleRequest.bind(null, slug, r.id, "done")}>
                    <button className="btn">Mark done</button>
                  </form>
                )}
                <form action={handleRequest.bind(null, slug, r.id, "declined")}>
                  <button className="btn-quiet">Decline</button>
                </form>
              </div>
            ) : (
              <div className="mt-1 text-xs">
                {r.status === "done" ? "Done" : "Declined"}
                {r.handled_by ? ` by ${r.handled_by}` : ""}
              </div>
            )}
          </li>
        ))}
        {!rows.length && <li className="p-3 text-sm text-neutral-500">No requests.</li>}
      </ul>
    </div>
  );
}
