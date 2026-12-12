import { requireMember } from "@/lib/data";
import { db } from "@/lib/db";
import { LinkRow, RowGroup } from "@/components/ui/Rows";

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
      <h1>Club settings</h1>
      <div className="space-y-2">
        <RowGroup title="Booking">
          <LinkRow href={a("/booking")} icon="clock" title="Tee times and booking rules" />
          <LinkRow href={a("/extras")} icon="flag" title="Guests, juniors, buggies" />
          <LinkRow href={a("/groups")} icon="people" title="Reserved times and groups" badge={counts.standing || null} />
          <LinkRow href={a("/no-shows")} icon="list" title="No-shows" />
        </RowGroup>
        <RowGroup title="Members">
          <LinkRow href={a("/members")} icon="people" title="Members and staff" fact={counts.members} />
          <LinkRow href={a("/applications")} icon="doc" title="Membership applications" />
          <LinkRow href={a("/requests")} icon="chat" title="Member requests" badge={counts.requests || null} />
          <LinkRow href={a("/messages")} icon="chat" title="Messages sent" />
        </RowGroup>
        <RowGroup title="Money">
          <LinkRow href={a("/billing")} icon="pay" title="Billing and dues" />
          <LinkRow href={c("/billing/accounts")} icon="doc" title="Accounts and Tally" />
        </RowGroup>
        <RowGroup title="Course and club">
          <LinkRow href={a("/club")} icon="club" title="Club details and privacy" />
          <LinkRow href={a("/tees")} icon="golf" title="Course and tees" />
          <LinkRow href={c("/club/settings")} icon="lessons" title="Lessons and range" />
          <LinkRow href={c("/leagues/manage")} icon="chart" title="Leagues and interclub" />
          <LinkRow href={a("/tv")} icon="tv" title="TV screens" />
        </RowGroup>
        <RowGroup title="Reports">
          <LinkRow href={a("/dashboard")} icon="chart" title="Committee dashboard" />
          <LinkRow href={a("/summary")} icon="doc" title="Monthly summary" />
        </RowGroup>
      </div>
    </div>
  );
}
