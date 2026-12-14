import Link from "next/link";
import { notFound } from "next/navigation";
import { requireMember } from "@/lib/data";
import { teeSets } from "@/lib/scores";
import { courseHeights, courseHoles, gpsPrefs, memberBag } from "@/lib/course-data";
import { holeReady } from "@/lib/course";
import { activeGroupId, liveCard } from "@/lib/play-data";
import HoleGps from "@/components/course/HoleGps";
import ScoreBar from "@/components/play/ScoreBar";

export default async function HolePage({ params }: { params: Promise<{ club: string; hole: string }> }) {
  const { club: slug, hole: h } = await params;
  const { club, member, now } = await requireMember(slug);
  const n = Number(h);
  const [holes, tees, prefs, bag, heights, groupId] = await Promise.all([
    courseHoles(club.id),
    teeSets(club.id),
    gpsPrefs(member.id),
    memberBag(member.id),
    courseHeights(club.id),
    activeGroupId(club.id, member.id, now.date),
  ]);
  const card = groupId ? await liveCard(club.id, groupId) : null;
  // Par and stroke index from the tees the group is playing (the first tees otherwise).
  const tee = tees.find((t) => t.id === card?.teeId) ?? tees[0];
  const ready = holes.filter(holeReady);
  const hole = ready.find((x) => x.hole === n);

  if (!hole) {
    // A hole without a map yet: the group's score can still be kept here.
    if (!(Number.isInteger(n) && n >= 1 && n <= 18)) notFound();
    const prev = n > 1 ? n - 1 : 18;
    const next = n < 18 ? n + 1 : 1;
    return (
      <div className="mx-auto max-w-lg">
        <div className="flex items-center justify-between">
          <Link href={`/${slug}/course/${prev}`} aria-label="Previous hole" className="btn-quiet">‹</Link>
          <div className="text-center">
            <h1 className="text-lg">Hole {n}</h1>
            <p className="text-xs text-neutral-500">{tee ? `Par ${tee.par[n - 1]}` : ""}</p>
          </div>
          <Link href={`/${slug}/course/${next}`} aria-label="Next hole" className="btn-quiet">›</Link>
        </div>
        <p className="card mt-4 p-4 text-center text-neutral-600">This hole has no map yet.</p>
        {tee && <ScoreBar slug={slug} memberId={member.id} hole={n} par={tee.par} si={tee.stroke_index} initial={card} />}
      </div>
    );
  }

  return (
    <HoleGps
      slug={slug}
      memberId={member.id}
      hole={hole}
      holes={ready}
      teeName={tee?.name ?? null}
      par={tee?.par[n - 1] ?? null}
      prefs={prefs}
      today={now.date}
      card={card}
      scorePar={tee?.par ?? null}
      scoreSi={tee?.stroke_index ?? null}
      bag={bag}
      heights={heights}
    />
  );
}
