import Link from "next/link";
import { dayBookings, requirePermission } from "@/lib/data";
import { courseHoles, livePositions, paceMinutes } from "@/lib/course-data";
import { formatDuration, holeReady, paceOf } from "@/lib/course";
import { formatTime } from "@/lib/time";
import AutoRefresh from "@/components/course/AutoRefresh";
import PaceMap, { type Spot } from "@/components/course/PaceMap";

const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

export default async function PacePage({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const { club, member, now } = await requirePermission(slug, "teesheet");
  const [bookings, positions, holes, pace] = await Promise.all([
    dayBookings(club.id, now.date),
    livePositions(club.id),
    courseHoles(club.id),
    paceMinutes(club.id),
  ]);
  const ready = holes.filter(holeReady);
  const used = new Set<string>();

  const groups = bookings
    .map((b) => {
      const ids = new Set(b.players.map((p) => p.member_id).filter(Boolean));
      const pos = positions
        .filter((p) => p.booking_id === b.id || ids.has(p.member_id))
        .sort((a, c) => a.age_minutes - c.age_minutes)[0];
      if (pos) positions.filter((p) => ids.has(p.member_id) || p.booking_id === b.id).forEach((p) => used.add(p.member_id));
      const teeMinutes = toMinutes(b.tee_time);
      const p = paceOf({
        teeMinutes,
        nowMinutes: now.minutes,
        startHole: parseInt(b.start_tee, 10) || 1,
        currentHole: pos?.hole ?? null,
        paceMinutes: pace,
      });
      return { b, pos, p };
    })
    // Groups that have teed off and are probably still out (or are still sending their position).
    .filter(({ p, pos }) => p.started && (pos || p.minutesOnCourse <= pace + 30));
  const later = bookings.filter((b) => toMinutes(b.tee_time) > now.minutes).length;
  const others = positions.filter((p) => !used.has(p.member_id));
  const slow = groups.filter((g) => g.p.slow).length;

  const spots: Spot[] = [
    ...groups
      .filter((g) => g.pos)
      .map((g) => ({
        lat: g.pos!.lat,
        lng: g.pos!.lng,
        slow: g.p.slow,
        label: `${formatTime(g.b.tee_time)} ${g.b.booked_by_name}${g.pos!.hole ? ` · hole ${g.pos!.hole}` : ""}`,
      })),
    ...others.map((p) => ({ lat: p.lat, lng: p.lng, slow: false, label: p.name })),
  ];

  return (
    <div className="space-y-4">
      <AutoRefresh seconds={30} />
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <Link href={`/${slug}/course`} className="text-sm text-neutral-600">← Course</Link>
          <h1 className="mt-1 text-xl font-semibold">Pace of play · today</h1>
          <p className="text-sm text-neutral-600">
            {groups.length} {groups.length === 1 ? "group" : "groups"} on the course
            {slow > 0 && <span className="font-medium text-red-700"> · {slow} behind pace</span>}
            {later > 0 && <> · {later} still to tee off</>} · pace {formatDuration(pace)} for 18 holes
            {member.role === "admin" && (
              <>
                {" "}(<Link href={`/${slug}/admin/course`} className="underline">change</Link>)
              </>
            )}
          </p>
        </div>
        <p className="text-xs text-neutral-500">Updates every 30 seconds. Only players who chose to share their location show.</p>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_24rem]">
        <div className="overflow-x-auto">
          <table className="card w-full min-w-[560px] text-sm" data-testid="pace-table">
            <thead className="text-left text-xs text-neutral-500">
              <tr>
                <th className="p-2">Tee time</th>
                <th className="p-2">Group</th>
                <th className="p-2">Hole</th>
                <th className="p-2">On course</th>
                <th className="p-2">Pace</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {groups.map(({ b, pos, p }) => (
                <tr key={b.id} className={p.slow ? "bg-red-50" : ""}>
                  <td className="p-2 whitespace-nowrap">
                    {formatTime(b.tee_time)}
                    <span className="block text-xs text-neutral-500">from tee {b.start_tee}</span>
                  </td>
                  <td className="p-2">{b.players.map((x) => x.name).join(", ")}</td>
                  <td className="p-2">
                    {pos ? (
                      <>
                        {pos.hole ?? "Off course"}
                        <span className="block text-xs text-neutral-500">
                          {pos.age_minutes < 1 ? "just now" : `${pos.age_minutes} min ago`}
                        </span>
                      </>
                    ) : (
                      <span className="text-neutral-400">Not shared</span>
                    )}
                  </td>
                  <td className="p-2 whitespace-nowrap">{formatDuration(p.minutesOnCourse)}</td>
                  <td className="p-2 whitespace-nowrap">
                    {p.lateBy == null ? (
                      <span className="text-neutral-400">–</span>
                    ) : p.slow ? (
                      <span className="font-medium text-red-700">{p.lateBy} min behind</span>
                    ) : p.lateBy > 0 ? (
                      <span className="text-amber-700">{p.lateBy} min behind</span>
                    ) : (
                      <span className="text-green-700">On pace</span>
                    )}
                  </td>
                </tr>
              ))}
              {!groups.length && (
                <tr>
                  <td colSpan={5} className="p-4 text-center text-neutral-500">No groups on the course right now.</td>
                </tr>
              )}
            </tbody>
          </table>
          {others.length > 0 && (
            <p className="mt-2 text-sm text-neutral-600">
              Also sharing, not in a booking today:{" "}
              {others.map((p) => `${p.name}${p.hole ? ` (hole ${p.hole})` : ""}`).join(", ")}
            </p>
          )}
        </div>
        {ready.length > 0 && <PaceMap holes={ready} spots={spots} />}
      </div>
    </div>
  );
}
