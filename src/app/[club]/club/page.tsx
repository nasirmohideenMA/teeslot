import { LinkRow, RowGroup } from "@/components/ui/Rows";
import type { IconName } from "@/components/ui/Icon";
import { coachOf, listNotices, requireClubUser } from "@/lib/extras-data";
import { sortNotices } from "@/lib/extras";

export default async function ClubHub({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const u = await requireClubUser(slug);
  const { club, member, visitor, now, extras } = u;
  const [coach, notices] = await Promise.all([coachOf(club.id, u), member ? listNotices(club.id) : []]);
  const live = sortNotices(notices, now.date);
  const base = `/${slug}/club`;

  const rows: { href: string; title: string; icon: IconName; badge?: number; show: boolean }[] = [
    { href: `/${slug}/tee-times`, title: "Book a tee time", icon: "book", show: !!member },
    { href: `/${slug}/events`, title: "Events", icon: "calendar", show: !!member },
    { href: `/${slug}/games`, title: "Find a game", icon: "people", show: !!member },
    { href: "/notices", title: "Notices", icon: "bell", badge: live.length, show: !!member },
    { href: `/${slug}/leagues`, title: "Order of merit", icon: "chart", show: !!member },
    { href: `/${slug}/directory`, title: "Members", icon: "search", show: !!member },
    { href: "/lessons", title: "Lessons", icon: "lessons", show: true },
    { href: "/academy", title: "Academy", icon: "academy", show: true },
    { href: "/range", title: "Driving range", icon: "target", show: !!member && extras.range.bays > 0 },
    { href: "/payments", title: "Payments", icon: "pay", show: !!visitor },
    { href: "/coach", title: "My coaching", icon: "flag", show: !!coach },
  ];

  return (
    <div className="rise mx-auto max-w-lg">
      <h1>{visitor ? `Welcome, ${visitor.name.split(" ")[0]}` : "Club"}</h1>
      <div className="mt-5">
        <RowGroup>
          {rows
            .filter((r) => r.show)
            .map((r) => (
              <LinkRow
                key={r.href}
                href={r.href.startsWith("/" + slug + "/") ? r.href : base + r.href}
                icon={r.icon}
                title={r.title}
                badge={r.badge || null}
              />
            ))}
        </RowGroup>
      </div>
    </div>
  );
}
