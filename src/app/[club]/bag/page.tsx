import { requireMember } from "@/lib/data";
import { memberBag, memberShotStats } from "@/lib/course-data";
import BagForm from "@/components/course/BagForm";
import Link from "@/components/ui/Link";
import { playingIndexes } from "@/lib/scores";
import { playOnly } from "@/lib/permissions";

export default async function BagPage({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  // Guests from other clubs may set a temporary bag too: kept until they sign out.
  const { club, member } = await requireMember(slug, undefined, { guests: true });
  // Never set: it opens filled with a typical bag for their club handicap, ready to adjust.
  const index = (await playingIndexes(club.id, "club", [member.id])).get(member.id)?.index ?? null;
  const [bag, shots] = await Promise.all([memberBag(member.id, index), memberShotStats(member.id)]);
  const typical = !(member as { bag?: unknown }).bag;
  return (
    <div className="mx-auto max-w-lg">
      {playOnly(club, member) && (
        <Link href={`/${slug}/play`} className="-ml-1 inline-flex min-h-11 items-center text-sm font-medium text-muted">← Play</Link>
      )}
      <h1>My bag</h1>
      <p className="text-sm text-muted">Tick the clubs you carry and how far each goes. The course map uses them to suggest a club.</p>
      {typical && <p className="note-warn mt-3 text-sm">Typical yardages for your handicap. Change any club, then Save.</p>}
      {member.play_guest && <p className="note-ok mt-3 text-sm">Kept for your next visit: play as guest with the same mobile number.</p>}
      <BagForm slug={slug} initial={bag} shots={shots} />
    </div>
  );
}
