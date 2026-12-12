import { notFound } from "next/navigation";
import { clubMembers, requireMember } from "@/lib/data";
import { bookingsToScore, teeSets } from "@/lib/scores";
import { courseHeights, courseHoles, gpsPrefs, memberBag } from "@/lib/course-data";
import { holeReady } from "@/lib/course";
import HoleGps from "@/components/course/HoleGps";

export default async function HolePage({ params }: { params: Promise<{ club: string; hole: string }> }) {
  const { club: slug, hole: h } = await params;
  const { club, member, now } = await requireMember(slug);
  const n = Number(h);
  const [holes, tees, prefs, members, toScore, bag, heights] = await Promise.all([
    courseHoles(club.id),
    teeSets(club.id),
    gpsPrefs(member.id),
    clubMembers(club.id),
    bookingsToScore(club.id, member.id, now.date),
    memberBag(member.id),
    courseHeights(club.id),
  ]);
  const ready = holes.filter(holeReady);
  const hole = ready.find((x) => x.hole === n);
  if (!hole) notFound();
  const booking = toScore.find((b) => b.play_date === now.date);

  return (
    <HoleGps
      slug={slug}
      memberId={member.id}
      hole={hole}
      holes={ready}
      par={tees[0]?.par[n - 1] ?? null}
      prefs={prefs}
      today={now.date}
      tees={tees}
      partners={booking?.partners ?? []}
      members={members.filter((m) => m.id !== member.id).map((m) => ({ id: m.id, name: m.name }))}
      bookingId={booking?.id}
      bag={bag}
      heights={heights}
    />
  );
}
