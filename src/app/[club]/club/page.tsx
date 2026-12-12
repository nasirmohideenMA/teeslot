import Link from "next/link";
import { can } from "@/lib/permissions";
import { coachOf, listNotices, requireClubUser } from "@/lib/extras-data";
import { sortNotices } from "@/lib/extras";

export default async function ClubHub({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const u = await requireClubUser(slug);
  const { club, member, visitor, now, extras } = u;
  const [coach, notices] = await Promise.all([coachOf(club.id, u), member ? listNotices(club.id) : []]);
  const live = sortNotices(notices, now.date);
  const base = `/${slug}/club`;

  const tiles = [
    { href: `/${slug}/events`, title: "Events", text: "Club events: reply, bring family and guests.", show: !!member },
    { href: `/${slug}/games`, title: "Find a game", text: "Join or post a game, and find partners.", show: !!member },
    { href: `/${slug}/leagues`, title: "Order of merit", text: "Season points table and interclub matches.", show: !!member },
    { href: `/${slug}/directory`, title: "Members", text: "Find a fellow member.", show: !!member },
    { href: "/lessons", title: "Lessons", text: "Book a lesson with one of the club's coaches.", show: true },
    { href: "/academy", title: "Academy", text: "Term batches for juniors and beginners.", show: true },
    { href: "/range", title: "Driving range", text: "Book a bay and buckets of balls.", show: !!member && extras.range.bays > 0 },
    { href: "/notices", title: "Notices", text: live.length ? `${live.length} from the club` : "News from the club.", show: !!member },
    { href: "/payments", title: "Payments", text: "Fees for lessons and the academy.", show: !!visitor },
    { href: "/coach", title: "My coaching", text: "Your lessons, batches, attendance and notes.", show: !!coach },
  ].filter((t) => t.show);

  const staff = member
    ? [
        { href: "/coaches", label: "Coaches and lessons", show: can(member, "academy") },
        { href: "/academy/manage", label: "Academy batches", show: can(member, "academy") },
        { href: "/coaches/pay", label: "Coach pay", show: can(member, "academy") },
        { href: "/visitors", label: "Non-member logins and fees", show: can(member, "academy") || can(member, "billing") },
        { href: "/charges", label: "Clubhouse charges", show: can(member, "charges") },
        { href: "/range/desk", label: "Range desk", show: can(member, "teesheet") && extras.range.bays > 0 },
        { href: "/notices", label: "Post a notice", show: can(member, "events") },
        { href: "/settings", label: "Lesson and range settings", show: member.role === "admin" },
      ].filter((s) => s.show)
    : [];

  return (
    <div className="mx-auto max-w-lg">
      <h1 className="text-xl font-semibold">{visitor ? `Welcome, ${visitor.name.split(" ")[0]}` : "Club"}</h1>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2">
        {tiles.map((t) => (
          <li key={t.href}>
            <Link href={t.href.startsWith("/" + slug + "/") ? t.href : base + t.href} className="card block h-full p-4 hover:border-brand">
              <div className="font-semibold text-brand">{t.title}</div>
              <div className="mt-1 text-sm text-neutral-600">{t.text}</div>
            </Link>
          </li>
        ))}
      </ul>
      {staff.length > 0 && (
        <>
          <h2 className="mt-8 font-semibold">For staff</h2>
          <ul className="card mt-2 divide-y divide-neutral-100">
            {staff.map((s) => (
              <li key={s.href}>
                <Link href={base + s.href} className="block p-3 text-sm hover:bg-neutral-50">
                  {s.label} <span className="text-neutral-400">→</span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
