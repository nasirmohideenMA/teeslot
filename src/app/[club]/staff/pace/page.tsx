import Link from "@/components/ui/Link";
import { requirePermission } from "@/lib/data";
import { courseHoles } from "@/lib/course-data";
import { paceBoard } from "@/lib/pace-data";
import { formatDuration, holeReady } from "@/lib/course";
import { formatTime } from "@/lib/time";
import AutoRefresh from "@/components/course/AutoRefresh";
import PaceMap, { type Spot } from "@/components/course/PaceMap";

export default async function PacePage({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const { club, member, now } = await requirePermission(slug, "teesheet");
  const [board, holes] = await Promise.all([paceBoard(club, now), courseHoles(club.id)]);
  const ready = holes.filter(holeReady);
  const { groups, later, others, targets } = board;
  const slow = board.behind.length;
  const nine = targets.nine || Math.round(targets.eighteen / 2);

  const spots: Spot[] = [
    ...groups
      .filter((g) => g.pos)
      .map((g) => ({
        lat: g.pos!.lat,
        lng: g.pos!.lng,
        slow: g.p.slow,
        label: `${formatTime(g.teeTime)} ${g.lead}${g.pos!.hole ? ` · hole ${g.pos!.hole}` : ""}`,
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
            {later > 0 && <> · {later} still to tee off</>} · pace {formatDuration(nine)} for 9 holes, {formatDuration(targets.eighteen)} for 18
            {member.role === "admin" && (
              <>
                {" "}(<Link href={`/${slug}/admin/course`} className="underline">change</Link>)
              </>
            )}
          </p>
        </div>
        <p className="text-xs text-neutral-500">Updates every 30 seconds. Where a group is comes from a shared location, or else from the holes scored on the app.</p>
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
              {groups.map(({ key, teeTime, startTee, holes, names, pos, scored, hole, p }) => (
                <tr key={key} className={p.slow ? "bg-red-50" : ""} data-slow={p.slow || undefined}>
                  <td className="p-2 whitespace-nowrap">
                    {formatTime(teeTime)}
                    <span className="block text-xs text-neutral-500">
                      {holes} holes from tee {startTee}
                    </span>
                  </td>
                  <td className="p-2">{names.join(", ")}</td>
                  <td className="p-2">
                    {hole ?? (pos ? "Off course" : <span className="text-neutral-400">–</span>)}
                    <span className="block text-xs text-neutral-500">
                      {pos
                        ? `GPS, ${pos.age_minutes < 1 ? "just now" : `${pos.age_minutes} min ago`}`
                        : scored
                          ? `${scored} ${scored === 1 ? "hole" : "holes"} on the card`
                          : scored === 0
                            ? "No scores yet"
                            : "Not shared"}
                    </span>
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
