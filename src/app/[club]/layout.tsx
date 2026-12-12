import Link from "next/link";
import { currentMember, isStaff } from "@/lib/data";
import { signOut } from "@/lib/actions";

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
  const staff = member && isStaff(member);
  return (
    <div style={{ ["--brand" as string]: club.brand_color }} className="min-h-dvh">
      <header className="bg-brand text-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <Link href={`/${slug}`} className="text-lg font-semibold">
            {club.name}
          </Link>
          {member && (
            <form action={signOut.bind(null, slug)}>
              <button className="text-sm text-white/80 hover:text-white">Sign out</button>
            </form>
          )}
        </div>
        {member && (
          <nav className="mx-auto flex max-w-5xl gap-1 overflow-x-auto px-2 pb-2 text-sm">
            <NavLink href={`/${slug}`}>Book</NavLink>
            <NavLink href={`/${slug}/bookings`}>My bookings</NavLink>
            <NavLink href={`/${slug}/scores`}>Scores</NavLink>
            <NavLink href={`/${slug}/account`}>My account</NavLink>
            {staff && <NavLink href={`/${slug}/staff`}>Tee sheet</NavLink>}
            {staff && <NavLink href={`/${slug}/billing`}>Billing</NavLink>}
            {member.role === "admin" && <NavLink href={`/${slug}/admin`}>Club settings</NavLink>}
          </nav>
        )}
      </header>
      <main className="mx-auto max-w-5xl px-4 py-5">{children}</main>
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
