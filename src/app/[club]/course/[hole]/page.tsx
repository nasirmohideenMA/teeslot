import { notFound } from "next/navigation";
import { requireMember } from "@/lib/data";
import { playingIndexes, teeSets } from "@/lib/scores";
import { courseHeights, courseHoles, gpsPrefs, memberBag, paceTargets } from "@/lib/course-data";
import { holeReady, paceTarget } from "@/lib/course";
import { activeGroupId, liveCard } from "@/lib/play-data";
import HoleGps, { HoleArrow } from "@/components/course/HoleGps";
import ScoreBar from "@/components/play/ScoreBar";
import { courseWeather } from "@/lib/weather-data";
import { windOf } from "@/lib/weather";
import { courseHandicaps, handicapNote } from "@/lib/card-handicaps";
import { roundStartMinutes } from "@/lib/pace-data";
import type { RoundPace } from "@/components/course/PaceChip";

export default async function HolePage({ params }: { params: Promise<{ club: string; hole: string }> }) {
  const { club: slug, hole: h } = await params;
  const { club, member, now } = await requireMember(slug, undefined, { guests: true });
  const n = Number(h);
  const [holes, tees, prefs, bag, heights, groupId] = await Promise.all([
    courseHoles(club.id),
    teeSets(club.id),
    gpsPrefs(member.id),
    memberBag(member.id),
    courseHeights(club.id),
    activeGroupId(club.id, member.id, now.date),
  ]);
  // Forecast wind for the course (cached per club); the hole screen works the same without it.
  // The player's handicap sets how wide the club reach arcs are drawn (wider for higher handicaps).
  const [card, weather, myIndex] = await Promise.all([
    groupId ? liveCard(club.id, groupId) : null,
    courseWeather(club.id, heights).catch(() => null),
    playingIndexes(club.id, club.rules.handicapSource, [member.id])
      .then((m) => m.get(member.id)?.index ?? null)
      .catch(() => null),
  ]);
  // Forecast wind and air (temperature, humidity, pressure), all used for plays-like. The hole screen turns the
  // forecast wind into the wind felt on each hole (open or sheltered).
  const windNow = windOf(weather?.now);
  const wind = windNow
    ? { ...windNow, tempC: weather?.now.temp ?? null, humidity: weather?.now.humidity ?? null, pressureHpa: weather?.now.pressure ?? null }
    : null;
  // Par and stroke index from the tees the group is playing (the first tees otherwise).
  const tee = tees.find((t) => t.id === card?.teeId) ?? tees[0];
  // Each member's strokes on these tees, for net scores and Stableford points on the card.
  const { hcps, from } = card
    ? await courseHandicaps(club.id, card.players.flatMap((p) => (p.memberId ? [p.memberId] : [])), tee, club.rules.handicapSource)
    : { hcps: {}, from: {} };
  const hcpNote = card
    ? handicapNote(card.players.flatMap((p) => (p.memberId ? [{ id: p.memberId, name: p.memberId === member.id ? "you" : p.name.split(" ")[0] }] : [])), from)
    : null;
  // The group's round time against the club's pace (today's card only). Left out if anything is missing.
  const pace: RoundPace | null =
    card && card.status === "playing" && card.playedOn === now.date
      ? await Promise.all([roundStartMinutes(club, card.id), paceTargets(club.id)])
          .then(([start, targets]) =>
            start == null
              ? null
              : {
                  minutesIn: now.minutes - start,
                  target: paceTarget(targets, card.holes),
                  holes: card.holes,
                  startHole: card.start,
                  groupId: card.id,
                  holesDone: card.order.filter((h) => card.players.some((p) => p.holes[h]?.state !== "empty")).length,
                },
          )
          .catch(() => null)
      : null;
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
          <HoleArrow href={`/${slug}/course/${prev}`} label="Previous hole" show dir="prev" />
          <div className="text-center">
            <h1 className="text-[1.75rem] leading-tight font-bold">Hole {n}</h1>
            <p className="text-sm font-medium text-muted">{tee ? `Par ${tee.par[n - 1]}` : ""}</p>
          </div>
          <HoleArrow href={`/${slug}/course/${next}`} label="Next hole" show dir="next" />
        </div>
        <p className="card mt-5 p-6 text-center text-muted">This hole has no map yet.</p>
        {tee && <ScoreBar slug={slug} memberId={member.id} hole={n} par={tee.par} si={tee.stroke_index} initial={card} hcps={hcps} hcpNote={hcpNote} />}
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
      yardsAll={tee?.yards ?? null}
      prefs={prefs}
      today={now.date}
      card={card}
      scorePar={tee?.par ?? null}
      scoreSi={tee?.stroke_index ?? null}
      bag={bag}
      noClubs={!!member.play_guest && !(member as { bag?: unknown }).bag}
      reachDefault={!!member.play_guest && !!(member as { bag?: unknown }).bag}
      handicap={myIndex}
      heights={heights}
      wind={wind}
      sheltered={club.sheltered_holes ?? []}
      temp={weather?.now.temp ?? null}
      rain={weather?.series ?? []}
      pace={pace}
      flag={club.flag && club.flag_on === now.date ? club.flag : null}
      hcps={hcps}
      hcpNote={hcpNote}
    />
  );
}
