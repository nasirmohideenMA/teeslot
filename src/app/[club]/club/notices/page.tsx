import Icon from "@/components/ui/Icon";
import Link from "@/components/ui/Link";
import { db } from "@/lib/db";
import { requireMember } from "@/lib/data";
import { can } from "@/lib/permissions";
import { listNotices } from "@/lib/extras-data";
import { deleteNotice, postNotice, togglePin } from "@/lib/extras-actions";
import { noticeLive, sortNotices } from "@/lib/extras";
import { formatDate } from "@/lib/time";
import { ActionButton, ActionForm } from "@/components/extras/forms";
import NoticeCard from "@/components/extras/NoticeCard";

export default async function Notices({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const { club, member, now } = await requireMember(slug);
  const editor = can(member, "events");
  const all = await listNotices(club.id);
  const live = sortNotices(all, now.date);
  const categories = editor
    ? ((await db()`select distinct category from members where club_id = ${club.id} and active order by category`).map((r) => r.category) as string[])
    : [];

  return (
    <div className={editor ? "grid gap-8 lg:grid-cols-[1fr_24rem]" : "mx-auto max-w-lg"}>
      <section>
        <h1>Notices</h1>
        {live.length === 0 && <p className="mt-3 text-sm text-muted">No notices right now.</p>}
        <div className="mt-3 space-y-3">
          {(editor ? all : live).map((n) => (
            <div key={n.id} className={noticeLive(n, now.date) ? "" : "opacity-50"}>
              <NoticeCard slug={slug} n={n} />
              {editor && (
                <div className="mt-1 flex flex-wrap items-center gap-3 px-1 text-xs text-muted">
                  <span>
                    {n.created_by_name ? `By ${n.created_by_name}` : ""}
                    {n.expires_on ? ` · ${noticeLive(n, now.date) ? "shows until" : "ended"} ${formatDate(n.expires_on)}` : ""}
                    {n.sent_to ? ` · WhatsApp to ${n.sent_to === "all" ? "all members" : n.sent_to}` : ""}
                  </span>
                  <ActionButton action={togglePin.bind(null, slug, n.id)} label={n.pinned ? "Unpin" : "Pin"} className="underline" />
                  <ActionButton action={deleteNotice.bind(null, slug, n.id)} label="Delete" confirm="Delete this notice?" className="text-red-700 underline" />
                </div>
              )}
            </div>
          ))}
        </div>
      </section>
      {editor && (
        <section>
          <Link href={`/${slug}/club`} className="-ml-1 inline-flex min-h-11 items-center gap-1 text-sm text-muted hover:text-ink"><Icon name="back" className="size-4" />Club</Link>
          <h2 className="mt-2 text-lg font-semibold">Post a notice</h2>
          <ActionForm action={postNotice.bind(null, slug)} submit="Post notice" reset className="card mt-2 space-y-3 p-4">
            <div>
              <label className="label" htmlFor="n-title">Title</label>
              <input id="n-title" name="title" className="input" required />
            </div>
            <div>
              <label className="label" htmlFor="n-body">Text</label>
              <textarea id="n-body" name="body" rows={4} className="input" />
            </div>
            <div>
              <label className="label" htmlFor="n-image">Picture (optional, under 100 KB)</label>
              <input id="n-image" name="image" type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="text-sm" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label" htmlFor="n-exp">Show until (optional)</label>
                <input id="n-exp" name="expiresOn" type="date" className="input" />
              </div>
              <label className="mt-6 flex items-center gap-2 text-sm">
                <input type="checkbox" name="pinned" /> Pin to the top
              </label>
            </div>
            <div>
              <label className="label" htmlFor="n-send">Also send on WhatsApp</label>
              <select id="n-send" name="sendTo" className="input" defaultValue="">
                <option value="">No</option>
                <option value="all">To all members</option>
                {categories.map((c) => (
                  <option key={c} value={`cat:${c}`}>To {c} only</option>
                ))}
              </select>
            </div>
          </ActionForm>
        </section>
      )}
    </div>
  );
}
