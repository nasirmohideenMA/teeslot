import { requireMember } from "@/lib/data";
import { db } from "@/lib/db";
import { LinkRow, PageHead, RowGroup } from "@/components/ui/Rows";

/** Club settings: a short list of setting areas, each on its own page. */
export default async function AdminPage({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const { club } = await requireMember(slug, ["admin"]);
  const [counts] = await db()`
    select (select count(*)::int from member_requests where club_id = ${club.id} and status = 'open') as requests,
           (select count(*)::int from standing_requests where club_id = ${club.id} and status = 'pending') as standing,
           (select count(*)::int from members where club_id = ${club.id} and active) as members`;
  const a = (p: string) => `/${slug}/admin${p}`;
  const c = (p: string) => `/${slug}${p}`;

  return (
    <div className="mx-auto max-w-lg">
      <PageHead title="Club settings" back={{ href: `/${slug}/manage`, label: "Manage" }} />
      <div className="-mt-3 space-y-1">
        <RowGroup title="Booking">
          <LinkRow href={a("/booking")} icon="clock" title="Tee times and booking rules" />
          <LinkRow href={a("/extras")} icon="flag" title="Guests, juniors, buggies" />
          <LinkRow href={a("/groups")} icon="people" title="Reserved times and groups" badge={counts.standing || null} />
          <LinkRow href={a("/no-shows")} icon="list" title="No-shows" />
        </RowGroup>
        <RowGroup title="Members and fees">
          <LinkRow href={a("/members")} icon="people" title="Members and staff" fact={counts.members} />
          <LinkRow href={a("/applications")} icon="doc" title="Membership applications" />
          <LinkRow href={a("/requests")} icon="chat" title="Member requests" badge={counts.requests || null} />
          <LinkRow href={a("/messages")} icon="chat" title="Messages sent" />
          <LinkRow href={a("/billing")} icon="pay" title="Billing and dues" />
        </RowGroup>
        <RowGroup title="Course and club">
          <LinkRow href={a("/club")} icon="club" title="Club details and privacy" />
          <LinkRow href={a("/tees")} icon="golf" title="Course and tees" />
          <LinkRow href={c("/club/settings")} icon="lessons" title="Lessons and range" />
          <LinkRow href={a("/tv")} icon="tv" title="TV screens" />
        </RowGroup>
      </div>
    </div>
  );
}
