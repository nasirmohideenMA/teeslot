import { notFound } from "next/navigation";
import { requireMember } from "@/lib/data";
import { can } from "@/lib/permissions";
import { clubExtras } from "@/lib/extras-data";
import { LinkRow, RowGroup } from "@/components/ui/Rows";
import type { IconName } from "@/components/ui/Icon";

/** Manage tab: every staff and secretary area, only those this person may use. */
export default async function ManagePage({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const { club, member } = await requireMember(slug);
  if (member.role === "member") notFound();
  const extras = await clubExtras(club.id);
  const admin = member.role === "admin";
  type Item = { href: string; title: string; icon: IconName; show: boolean };
  const groups: { title: string; items: Item[] }[] = [
    {
      title: "Desk",
      items: [
        { href: "/staff", title: "Tee sheet", icon: "list", show: can(member, "teesheet") },
        { href: "/staff/checkin", title: "Check-in QR code", icon: "qr", show: can(member, "teesheet") },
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
        { href: "/competitions", title: "Competitions", icon: "trophy", show: can(member, "tournaments") },
        { href: "/leagues/manage", title: "Order of merit and leagues", icon: "chart", show: can(member, "tournaments") },
        { href: "/club/coaches", title: "Coaches and lessons", icon: "lessons", show: can(member, "academy") },
        { href: "/club/academy/manage", title: "Academy batches", icon: "academy", show: can(member, "academy") },
        { href: "/club/coaches/pay", title: "Coach pay", icon: "money", show: can(member, "academy") },
      ],
    },
    {
      title: "Club life",
      items: [
        { href: "/events/new", title: "New event", icon: "calendar", show: can(member, "events") },
        { href: "/club/notices", title: "Notices", icon: "bell", show: can(member, "events") },
      ],
    },
    {
      title: "Secretary",
      items: [
        { href: "/admin", title: "Club settings", icon: "cog", show: admin },
        { href: "/admin/dashboard", title: "Committee dashboard", icon: "chart", show: admin },
      ],
    },
  ];
  const visible = groups.map((g) => ({ ...g, items: g.items.filter((i) => i.show) })).filter((g) => g.items.length);

  return (
    <div className="mx-auto max-w-lg">
      <h1>Manage</h1>
      {visible.length === 0 && <p className="muted mt-4">Nothing to manage yet. Ask the secretary.</p>}
      {visible.map((g) => (
        <RowGroup key={g.title} title={g.title}>
          {g.items.map((i) => (
            <LinkRow key={i.href} href={`/${slug}${i.href}`} icon={i.icon} title={i.title} />
          ))}
        </RowGroup>
      ))}
    </div>
  );
}
