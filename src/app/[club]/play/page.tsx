import { clubMembers, myBookings, requireMember } from "@/lib/data";
import { teeSets } from "@/lib/scores";
import { minutesUntil } from "@/lib/rules";
import { courseHoles } from "@/lib/course-data";
import { holeReady } from "@/lib/course";
import PlaySetup from "@/components/play/PlaySetup";
import { activeGroupId, liveCard } from "@/lib/play-data";
import { carryOn } from "@/lib/play";

/** Play: choose tees, 9 or 18, the starting hole and who you're with, then go to the first hole's map. */
export default async function PlayPage({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const { club, member, now } = await requireMember(slug);
  const [tees, members, bookings, holes, groupId] = await Promise.all([
    teeSets(club.id),
    clubMembers(club.id),
    myBookings(club.id, member.id, now.date),
    courseHoles(club.id),
    activeGroupId(club.id, member.id, now.date),
  ]);
  const card = groupId ? await liveCard(club.id, groupId) : null;
  const active = card ? carryOn(card, member.id, null) : null;
  // Today's booking nearest to now (one that started up to 5 hours ago counts): fills in the group and the hole.
  const today = bookings
    .filter((b) => b.play_date === now.date && minutesUntil(now, b.play_date, b.tee_time) > -300)
    .filter((b) => b.players.some((p) => p.member_id === member.id))[0];
  const partners = (today?.players ?? [])
    .filter((p) => p.member_id && p.member_id !== member.id)
    .map((p) => ({ id: p.member_id!, name: p.name }));

  return (
    <div className="mx-auto max-w-lg">
      <h1>Play</h1>
      {!tees.length ? (
        <p className="mt-2 text-neutral-600">Playing opens once the club adds its scorecard.</p>
      ) : (
        <PlaySetup
          slug={slug}
          active={active}
          tees={tees.map((t) => ({ id: t.id, name: t.name }))}
          startTees={club.rules.startTees}
          mapped={holes.filter(holeReady).map((h) => h.hole)}
          booking={today ? { id: today.id, time: today.tee_time, start: Number(today.start_tee) || 1, holes: today.holes } : null}
          partners={partners}
          members={members.filter((m) => m.id !== member.id).map((m) => ({ id: m.id, name: m.name }))}
        />
      )}
    </div>
  );
}
