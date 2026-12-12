import Link from "next/link";
import { currentMember } from "@/lib/data";
import { signOut } from "@/lib/actions";
import { AppNav, SubTabs, type Tab } from "@/components/ui/AppNav";
import ConsentScreen from "@/components/booking/ConsentScreen";
import { currentVisitor } from "@/lib/extras-data";

export async function generateMetadata({ params }: { params: Promise<{ club: string }> }) {
  const { club } = await currentMember((await params).club);
  return { title: `${club.name} · TeeSlot` };
}

export default async function ClubLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ club: string }>;
}) {
  const slug = (await params).club;
  const { club, member } = await currentMember(slug);
  // Non-member logins (academy parents, lesson clients) only ever see the Club pages.
  const visitor = member ? null : await currentVisitor(slug);
  // Menu: a few tabs (bottom bar on phones, top bar on desktop). "match" lists the pages that belong to each tab.
  const manage = !!member && member.role !== "member";
  const tabs: Tab[] = member
    ? [
        { href: "", label: "Book", icon: "book", match: ["", "/book", "/slot", "/checkin"] },
        { href: "/bookings", label: "My golf", icon: "golf", match: ["/bookings", "/scores", "/competitions", "/course", "/players"] },
        { href: "/club", label: "Club", icon: "club", match: ["/club", "/events", "/games", "/leagues", "/directory"] },
        { href: "/me", label: "Me", icon: "me", match: ["/me", "/account", "/profile", "/invoices", "/groups", "/privacy", "/sponsor"] },
        ...(manage
          ? [{ href: "/manage", label: "Manage", icon: "manage" as const, match: MANAGE_PATHS }]
          : []),
      ]
    : visitor
      ? [
          { href: "/club", label: "Club", icon: "club", match: ["/club"] },
          { href: "/club/lessons", label: "Lessons", icon: "lessons", match: ["/club/lessons"] },
          { href: "/club/academy", label: "Academy", icon: "academy", match: ["/club/academy"] },
          { href: "/club/payments", label: "Payments", icon: "pay", match: ["/club/payments"] },
        ]
      : [];
  const showNav = !!((member && member.consent_at) || visitor);
  return (
    <div style={{ ["--brand" as string]: club.brand_color }} className="min-h-dvh">
      <header className="sticky top-0 z-30 bg-brand text-white print:hidden">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-3 px-4">
          <Link href={visitor ? `/${slug}/club` : `/${slug}`} className="truncate text-base font-semibold">
            {club.name}
          </Link>
          {showNav && <AppNav slug={slug} tabs={tabs} place="top" />}
          {visitor && (
            <form action={signOut.bind(null, slug)}>
              <button className="min-h-11 px-1 text-sm text-white/80 hover:text-white">Sign out</button>
            </form>
          )}
        </div>
      </header>
      <main className={`mx-auto max-w-5xl px-4 pt-5 ${showNav ? "pb-[calc(var(--nav-h)+env(safe-area-inset-bottom)+2rem)] md:pb-10" : "pb-10"}`}>
        {member && member.consent_at && (
          <SubTabs
            slug={slug}
            items={[
              { href: "/bookings", label: "Bookings" },
              { href: "/scores", label: "Scores" },
              { href: "/competitions", label: "Competitions" },
              { href: "/course", label: "Course" },
            ]}
          />
        )}
        {/* First sign-in: members accept the privacy notice before using the app (DPDP Act). */}
        {member && !member.consent_at ? <ConsentScreen slug={slug} club={club.name} /> : children}
      </main>
      {showNav && <AppNav slug={slug} tabs={tabs} place="bottom" />}
    </div>
  );
}

/** Staff and secretary pages: all reached from the Manage tab. */
const MANAGE_PATHS = [
  "/manage",
  "/staff",
  "/billing",
  "/admin",
  "/club/coaches",
  "/club/academy/manage",
  "/club/visitors",
  "/club/charges",
  "/club/range/desk",
  "/club/settings",
  "/competitions/new",
  "/leagues/manage",
  "/events/new",
];
