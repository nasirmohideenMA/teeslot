import { notFound } from "next/navigation";
import { requireMember } from "@/lib/data";
import { can } from "@/lib/permissions";
import { clubExtras } from "@/lib/extras-data";
import { clubGlance, type Glance } from "@/lib/glance";
import { formatMoneyShort } from "@/lib/billing";
import { formatDate } from "@/lib/time";
import { LinkRow } from "@/components/ui/Rows";
import { StatStrip, TileGroup, type Tile } from "@/components/manage/Tiles";
import { db } from "@/lib/db";

/** Manage tab: every staff and secretary area, only those this person may use. */
export default async function ManagePage({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const { club, member, now } = await requireMember(slug);
  if (member.role === "member") notFound();
  const reports = can(member, "reports");
  const [extras, glance] = await Promise.all([clubExtras(club.id), reports ? clubGlance(club, now.date) : null]);
  const admin = member.role === "admin";
  const pending = admin ? await settingsPending(club.id) : 0;
  type Item = Tile & { show: boolean };
  const groups: { title: string; items: Item[] }[] = [
    {
      title: "Desk",
      items: [
        { href: "/staff", title: "Tee sheet", icon: "list", show: can(member, "teesheet") },
        { href: "/staff/checkin", title: "Check-in QR", icon: "qr", show: can(member, "teesheet") },
        { href: "/staff/pace", title: "Pace of play", icon: "clock", show: can(member, "teesheet") },
        { href: "/club/range/desk", title: "Range desk", icon: "target", show: can(member, "teesheet") && extras.range.bays > 0 },
        { href: "/club/charges", title: "Clubhouse charges", icon: "money", show: can(member, "charges") },
      ],
    },
    {
      title: "Money",
      items: [
        { href: "/billing", title: "Billing", icon: "pay", show: can(member, "billing") },
        { href: "/billing/accounts", title: "Accounts and Tally", icon: "doc", show: can(member, "billing") },
        { href: "/club/visitors", title: "Non-member logins", icon: "people", show: can(member, "academy") || can(member, "billing") },
      ],
    },
    {
      title: "Golf",
      items: [
        { href: "/scores/approve", title: "Scores to approve", icon: "flag", show: can(member, "scores") },
        { href: "/scores/ghin", title: "GHIN indexes", icon: "chart", show: can(member, "scores") },
        { href: "/competitions", title: "Competitions", icon: "trophy", show: can(member, "tournaments") },
        { href: "/leagues/manage", title: "Merit and leagues", icon: "chart", show: can(member, "tournaments") },
        { href: "/club/coaches", title: "Coaches and lessons", icon: "lessons", show: can(member, "academy") },
        { href: "/club/academy/manage", title: "Academy batches", icon: "academy", show: can(member, "academy") },
        { href: "/club/coaches/pay", title: "Coach pay", icon: "money", show: can(member, "academy") },
      ],
    },
    {
      title: "Club",
      items: [
        { href: "/admin", title: "Club settings", icon: "cog", show: admin, badge: pending || null },
        { href: "/events/new", title: "New event", icon: "calendar", show: can(member, "events") },
        { href: "/club/notices", title: "Notices", icon: "bell", show: can(member, "events") },
        { href: "/admin/dashboard", title: "Committee dashboard", icon: "chart", show: reports },
        { href: "/admin/summary", title: "Monthly summary", icon: "doc", show: reports },
        { href: "/usage", title: "Who uses the app", icon: "people", show: !!member.is_owner },
      ],
    },
  ];
  const visible = groups
    .map((g) => ({ ...g, items: g.items.filter((i) => i.show).map((i) => ({ ...i, href: `/${slug}${i.href}` })) }))
    .filter((g) => g.items.length);

  return (
    <div className="mx-auto max-w-lg sm:max-w-2xl">
      <header className="mb-5">
        <p className="eyebrow text-brand">{formatDate(now.date, "long")}</p>
        <h1 className="mt-1">Manage</h1>
      </header>
      {glance && <GlanceCard slug={slug} g={glance} today={now.date} desk={can(member, "teesheet")} money={can(member, "billing")} />}
      {visible.length === 0 && <p className="muted mt-4">Nothing to manage yet. Ask the secretary.</p>}
      <div className="space-y-1">
        {visible.map((g) => (
          <TileGroup key={g.title} title={g.title} tiles={g.items} />
        ))}
      </div>
    </div>
  );
}

/** Things waiting for the secretary inside Club settings: open member requests and reserved-time requests. */
async function settingsPending(clubId: string): Promise<number> {
  const [r] = await db()`
    select (select count(*)::int from member_requests where club_id = ${clubId} and status = 'open')
         + (select count(*)::int from standing_requests where club_id = ${clubId} and status = 'pending') as n`;
  return r.n;
}

/** Short, view-only summary for the committee: today, this week, money owed, what is coming up. */
function GlanceCard({ slug, g, today, desk, money }: { slug: string; g: Glance; today: string; desk: boolean; money: boolean }) {
  const stats: { label: string; value: string; sub: string; href?: string }[] = [
    { label: "Today", value: `${g.todayBookings}`, sub: `${g.todayBookings === 1 ? "group" : "groups"} · ${g.todayPlayers} players`, href: desk ? "/staff" : undefined },
    { label: "Next 7 days", value: `${g.weekBookings}`, sub: g.weekBookings === 1 ? "booking" : "bookings" },
    { label: "Dues overdue", value: `${g.overdue}`, sub: g.overdue === 1 ? "account" : "accounts", href: money ? "/billing?show=overdue" : undefined },
    { label: "Owed to the club", value: formatMoneyShort(g.owing), sub: "incl. GST", href: money ? "/billing" : undefined },
  ];
  return (
    <div className="space-y-1" data-testid="glance">
      <StatStrip stats={stats.map((s) => ({ ...s, href: s.href && `/${slug}${s.href}` }))} />
      <section>
        <h2 className="section-title">Coming up</h2>
        {g.coming.length ? (
          <div className="list">
            {g.coming.slice(0, 3).map((c) => (
              <LinkRow
                key={c.id}
                href={`/${slug}/${c.kind === "event" ? "events" : "competitions"}/${c.id}`}
                icon={c.kind === "event" ? "calendar" : "trophy"}
                title={c.title}
                fact={c.date === today ? "Today" : formatDate(c.date)}
              />
            ))}
          </div>
        ) : (
          <p className="muted text-sm">No competitions or events coming up.</p>
        )}
      </section>
    </div>
  );
}
