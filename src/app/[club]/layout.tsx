import Link from "next/link";
import { currentMember } from "@/lib/data";
import { can } from "@/lib/permissions";
import { signOut } from "@/lib/actions";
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
  // Menu: one line per page. "show" decides who sees it.
  const nav: { href: string; label: string; show: boolean }[] = member
    ? [
        { href: "", label: "Book", show: true },
        { href: "/bookings", label: "My bookings", show: true },
        { href: "/scores", label: "Scores", show: true },
        { href: "/directory", label: "Members", show: true },
        { href: "/course", label: "Course", show: true },
        { href: "/competitions", label: "Competitions", show: true },
        { href: "/events", label: "Events", show: true },
        { href: "/games", label: "Find a game", show: true },
        { href: "/account", label: "My account", show: true },
        { href: "/profile", label: "Profile", show: true },
        { href: "/club", label: "Club", show: true },
        { href: "/staff", label: "Tee sheet", show: can(member, "teesheet") },
        { href: "/billing", label: "Billing", show: can(member, "billing") },
        { href: "/admin", label: "Club settings", show: member.role === "admin" },
      ]
    : visitor
      ? [
          { href: "/club", label: "Club", show: true },
          { href: "/club/lessons", label: "Lessons", show: true },
          { href: "/club/academy", label: "Academy", show: true },
          { href: "/club/payments", label: "Payments", show: true },
        ]
      : [];
  const signedIn = !!(member || visitor);
  return (
    <div style={{ ["--brand" as string]: club.brand_color }} className="min-h-dvh">
      <header className="bg-brand text-white print:hidden">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <Link href={visitor ? `/${slug}/club` : `/${slug}`} className="text-lg font-semibold">
            {club.name}
          </Link>
          {signedIn && (
            <form action={signOut.bind(null, slug)}>
              <button className="text-sm text-white/80 hover:text-white">Sign out</button>
            </form>
          )}
        </div>
        {((member && member.consent_at) || visitor) && (
          <nav className="mx-auto flex max-w-5xl gap-1 overflow-x-auto px-2 pb-2 text-sm">
            {nav
              .filter((n) => n.show)
              .map((n) => (
                <NavLink key={n.href} href={`/${slug}${n.href}`}>
                  {n.label}
                </NavLink>
              ))}
          </nav>
        )}
      </header>
      <main className="mx-auto max-w-5xl px-4 py-5">
        {/* First sign-in: members accept the privacy notice before using the app (DPDP Act). */}
        {member && !member.consent_at ? <ConsentScreen slug={slug} club={club.name} /> : children}
      </main>
    </div>
  );
}

function NavLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="whitespace-nowrap rounded-md px-3 py-1.5 text-white/90 hover:bg-white/15">
      {children}
    </Link>
  );
}
