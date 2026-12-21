import { db } from "@/lib/db";
import { clubMembers, myBookings, requireMember } from "@/lib/data";
import { playingIndexes, teeSets } from "@/lib/scores";
import { minutesUntil } from "@/lib/rules";
import { courseHoles } from "@/lib/course-data";
import { holeReady } from "@/lib/course";
import PlaySetup from "@/components/play/PlaySetup";
import { activeGroupId, liveCard } from "@/lib/play-data";
import { carryOn } from "@/lib/play";

/** Play: choose tees, 9 or 18, the starting hole and who you're with, then go to the first hole's map. */
export default async function PlayPage({
  params,
  searchParams,
}: {
  params: Promise<{ club: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  const slug = (await params).club;
  const sp = await searchParams;
  const { club, member, now } = await requireMember(slug, undefined, { guests: true });
  // Guests from other clubs play alone on their card: no member list, bookings or competitions.
  const guest = !!member.play_guest;
  const [tees, members, bookings, holes, groupId, indexes] = await Promise.all([
    teeSets(club.id),
    guest ? [] : clubMembers(club.id),
    guest ? [] : myBookings(club.id, member.id, now.date),
    courseHoles(club.id),
    activeGroupId(club.id, member.id, now.date),
    playingIndexes(club.id, "club", [member.id]),
  ]);
  const official = (member as { official_index?: string | number | null }).official_index;
  const handicap = { club: indexes.get(member.id)?.index ?? null, index: official == null ? null : Number(official) };
  // Entered in a competition today: the round starts as a competition round (holes straight on, no "finish after 9?").
  const [comp] = guest ? [] : await db()`
    select c.name from comp_entries e join competitions c on c.id = e.competition_id
    where c.club_id = ${club.id} and c.play_date = ${now.date} and e.member_id = ${member.id} and e.status = 'entered'
    order by c.start_time limit 1`;
  const card = groupId ? await liveCard(club.id, groupId) : null;
  const active = card ? { ...carryOn(card, member.id, null), groupId: card.id } : null;
  // Today's booking nearest to now (one that started up to 5 hours ago counts): fills in the group and the hole.
  const today = bookings
    .filter((b) => b.play_date === now.date && minutesUntil(now, b.play_date, b.tee_time) > -300)
    .filter((b) => b.players.some((p) => p.member_id === member.id))[0];
  const partners = (today?.players ?? [])
    .filter((p) => p.member_id && p.member_id !== member.id)
    .map((p) => ({ id: p.member_id!, name: p.name }));

  return (
    <div className="mx-auto max-w-lg">
      {!tees.length ? (
        <>
          <h1>Play</h1>
          <p className="mt-2 text-neutral-600">Playing opens once the club adds its scorecard.</p>
        </>
      ) : (
        <PlaySetup
          slug={slug}
          active={active}
          tees={tees.map((t) => ({ id: t.id, name: t.name }))}
          startTees={club.rules.startTees}
          competition={(comp?.name as string) ?? null}
          mapped={holes.filter(holeReady).map((h) => h.hole)}
          booking={today ? { id: today.id, time: today.tee_time, start: Number(today.start_tee) || 1, holes: today.holes } : null}
          partners={partners}
          members={members.filter((m) => m.id !== member.id).map((m) => ({ id: m.id, name: m.name }))}
          handicap={handicap}
          guestPlayer={guest}
          saved={guest && !!sp.saved}
          bagSet={guest && !!(member as { bag?: unknown }).bag}
        />
      )}
    </div>
  );
}
