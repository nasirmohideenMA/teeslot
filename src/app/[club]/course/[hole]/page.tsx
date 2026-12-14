import { notFound } from "next/navigation";
import { clubMembers, requireMember } from "@/lib/data";
import { bookingsToScore, teeSets } from "@/lib/scores";
import { courseHeights, courseHoles, gpsPrefs, memberBag } from "@/lib/course-data";
import { holeReady } from "@/lib/course";
import Link from "next/link";
import HoleGps from "@/components/course/HoleGps";
import ScoreBar from "@/components/play/ScoreBar";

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
  const booking = toScore.find((b) => b.play_date === now.date);
  const others = members.filter((m) => m.id !== member.id).map((m) => ({ id: m.id, name: m.name }));
  if (!hole) {
    // A hole without a map yet: the score can still be kept here during a round.
    if (!(Number.isInteger(n) && n >= 1 && n <= 18)) notFound();
    const prev = n > 1 ? n - 1 : 18;
    const next = n < 18 ? n + 1 : 1;
    return (
      <div className="mx-auto max-w-lg">
        <div className="flex items-center justify-between">
          <Link href={`/${slug}/course/${prev}`} aria-label="Previous hole" className="btn-quiet">‹</Link>
          <div className="text-center">
            <h1 className="text-lg">Hole {n}</h1>
            <p className="text-xs text-neutral-500">{tees[0] ? `Par ${tees[0].par[n - 1]}` : ""}</p>
          </div>
          <Link href={`/${slug}/course/${next}`} aria-label="Next hole" className="btn-quiet">›</Link>
        </div>
        <p className="card mt-4 p-4 text-center text-neutral-600">This hole has no map yet.</p>
        <ScoreBar slug={slug} memberId={member.id} memberName={member.name} hole={n} today={now.date} tees={tees}
          partners={booking?.partners ?? []} members={others} bookingId={booking?.id} />
      </div>
    );
  }

  return (
    <HoleGps
      slug={slug}
      memberId={member.id}
      memberName={member.name}
      hole={hole}
      holes={ready}
      par={tees[0]?.par[n - 1] ?? null}
      prefs={prefs}
      today={now.date}
      tees={tees}
      partners={booking?.partners ?? []}
      members={others}
      bookingId={booking?.id}
      bag={bag}
      heights={heights}
    />
  );
}
