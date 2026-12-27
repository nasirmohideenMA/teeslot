import type { Metadata, Viewport } from "next";
import Link from "@/components/ui/Link";
import { currentMember, getClub, needsConsent } from "@/lib/data";
import { signOut } from "@/lib/actions";
import { AppNav, SubTabs, type Tab } from "@/components/ui/AppNav";
import ConsentScreen from "@/components/booking/ConsentScreen";
import { currentVisitor } from "@/lib/extras-data";
import InstallPrompt from "@/components/ui/InstallPrompt";
import { appName } from "@/lib/app-icons";
import { playOnly } from "@/lib/permissions";

// Installed on a phone's home screen, the app opens full screen (no browser bar): see manifest.webmanifest.
export async function generateMetadata({ params }: { params: Promise<{ club: string }> }): Promise<Metadata> {
  const slug = (await params).club;
  const club = await getClub(slug);
  if (!club) return { title: "TeeSlot" };
  const icons = club.logo ?? "";
  return {
    title: `${club.name} · TeeSlot`,
    manifest: `/${slug}/manifest.webmanifest`,
    icons: {
      icon: club.logo ? [{ url: `${icons}/icon-192.png`, sizes: "192x192", type: "image/png" }] : undefined,
      apple: club.logo ? `${icons}/apple-touch-icon.png` : "/apple-icon.png",
    },
    appleWebApp: { capable: true, title: appName(club.name), statusBarStyle: "black-translucent" },
    other: { "apple-mobile-web-app-capable": "yes" },
  };
}

export async function generateViewport({ params }: { params: Promise<{ club: string }> }): Promise<Viewport> {
  const club = await getClub((await params).club);
  return {
    width: "device-width",
    initialScale: 1,
    viewportFit: "cover",
    themeColor: club?.brand_color ?? "#1f6f43",
  };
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
  // Guests from other clubs only ever see Play: no tabs, just a way to sign out. So do the ordinary members of a
  // club that shows its members only Play (they sign out from the Play page).
  const guest = !!member?.play_guest;
  const lean = playOnly(club, member);
  const tabs: Tab[] = lean
    ? []
    : member
    ? [
        { href: "", label: "Home", icon: "home", match: ["", "/golf", "/bookings", "/scores", "/competitions", "/course", "/weather"] },
        { href: "/club", label: "Club", icon: "pillars", match: ["/club", "/tee-times", "/book", "/slot", "/checkin", "/events", "/games", "/leagues", "/directory", "/players", "/sponsor"] },
        { href: "/play", label: "Play", icon: "play", match: ["/play"], primary: true },
        { href: "/me", label: "Me", icon: "me", match: ["/me", "/account", "/profile", "/invoices", "/groups", "/privacy", "/bag"] },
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
  // Privacy consent is asked once, at first sign-in, only after the club turns it on (at rollout).
  const consent = needsConsent(club, member);
  const showNav = !lean && !!((member && !consent) || visitor);
  return (
    <div style={{ ["--brand" as string]: club.brand_color }} className="min-h-dvh" data-marks={club.card_marks === "club" ? "club" : undefined}>
      <header className="sticky top-0 z-30 bg-gradient-to-b from-brand to-brand-dark pt-[env(safe-area-inset-top)] text-white shadow-[0_1px_0_rgb(0_0_0/0.06)] print:hidden">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-3 px-[max(1rem,env(safe-area-inset-left))]">
          <Link
            href={visitor ? `/${slug}/club` : lean ? `/${slug}/play` : `/${slug}`}
            className="flex min-w-0 items-center gap-3 text-[1.0625rem] font-semibold tracking-[-0.01em]"
          >
            {club.logo && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`${club.logo}/logo-96.png`} alt="" width={36} height={36} className="size-9 shrink-0 rounded-[0.7rem] ring-1 ring-white/25" />
            )}
            <span className="truncate">{club.name}</span>
          </Link>
          {showNav && <AppNav slug={slug} tabs={tabs} place="top" />}
          {(visitor || guest) && (
            <form action={signOut.bind(null, slug)}>
              <button className="min-h-11 px-1 text-sm text-white/80 hover:text-white">Sign out</button>
            </form>
          )}
        </div>
      </header>
      <main className={`mx-auto max-w-5xl px-[max(1.125rem,env(safe-area-inset-left))] pt-6 ${showNav ? "pb-[calc(var(--nav-h)+env(safe-area-inset-bottom)+2rem)] md:pb-10" : "pb-10"}`}>
        {member && !lean && !consent && (
          <SubTabs
            slug={slug}
            items={[
              { href: "/scores", label: "Scores" },
              { href: "/competitions", label: "Competitions" },
              { href: "/course", label: "Course" },
            ]}
          />
        )}
        {/* First sign-in: members accept the privacy notice before using the app (DPDP Act). */}
        {consent ? <ConsentScreen slug={slug} club={club.name} /> : children}
      </main>
      {showNav && <AppNav slug={slug} tabs={tabs} place="bottom" />}
      <InstallPrompt name={appName(club.name)} raised={showNav} />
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
  "/scores/approve",
  "/scores/ghin",
  "/leagues/manage",
  "/events/new",
];
