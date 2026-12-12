import Link from "next/link";
import { clubMembers, getBooking, requireMember } from "@/lib/data";
import { teeSets } from "@/lib/scores";
import ScoreForm from "@/components/scores/ScoreForm";

export default async function NewScore({
  params,
  searchParams,
}: {
  params: Promise<{ club: string }>;
  searchParams: Promise<{ booking?: string }>;
}) {
  const slug = (await params).club;
  const { booking: bookingId } = await searchParams;
  const { club, member, now } = await requireMember(slug);
  const [tees, members, booking] = await Promise.all([
    teeSets(club.id),
    clubMembers(club.id),
    bookingId ? getBooking(club.id, bookingId) : null,
  ]);
  const inBooking = booking?.players.some((p) => p.member_id === member.id) ? booking : null;
  const partners = (inBooking?.players ?? [])
    .filter((p) => p.member_id && p.member_id !== member.id)
    .map((p) => ({ id: p.member_id!, name: p.name }));

  return (
    <div className="mx-auto max-w-lg">
      <Link href={`/${slug}/scores`} className="text-sm text-neutral-600">← Scores</Link>
      <h1 className="mt-2 text-xl font-semibold">Enter a score</h1>
      {!tees.length ? (
        <p className="mt-2 text-neutral-600">Score entry opens once the club adds its course rating and scorecard.</p>
      ) : (
        <>
          <p className="mt-1 text-sm text-neutral-600">
            Enter the strokes you took on each hole. A partner you played with confirms it before it counts.
          </p>
          <ScoreForm
            slug={slug}
            tees={tees}
            partners={partners}
            members={members.filter((m) => m.id !== member.id).map((m) => ({ id: m.id, name: m.name }))}
            date={inBooking?.play_date ?? now.date}
            today={now.date}
            bookingId={inBooking?.id}
          />
        </>
      )}
    </div>
  );
}
