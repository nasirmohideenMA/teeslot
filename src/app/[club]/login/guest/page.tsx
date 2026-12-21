import { redirect } from "next/navigation";
import { currentMember } from "@/lib/data";
import Link from "@/components/ui/Link";
import GuestForm from "@/components/play/GuestForm";

/** Golfers from other clubs (no membership number here) play as guests: name and mobile, Play only. */
export default async function GuestPage({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const { club, member } = await currentMember(slug);
  if (member) redirect(`/${slug}/${member.play_guest ? "play" : ""}`);
  return (
    <div className="rise mx-auto max-w-sm pt-2">
      <h1>Play as guest</h1>
      <p className="mt-1.5 text-[0.9375rem] text-muted">For golfers from other clubs playing at {club.name}.</p>
      <p className="note-warn mt-4" data-testid="guest-bag-note">
        Until you set My bag with your own club yardages, club suggestions use a typical bag for your handicap. Set
        your bag on the Play screen; it is kept for your next visit with this mobile number.
      </p>
      <div className="card mt-4 p-5">
        <GuestForm slug={slug} />
      </div>
      <p className="mt-4 text-center text-sm text-muted">
        Guest rounds are casual: they don&apos;t count for competitions or handicaps.
      </p>
      <Link href={`/${slug}/login`} className="btn-quiet mt-2 w-full">
        Member? Sign in
      </Link>
    </div>
  );
}
