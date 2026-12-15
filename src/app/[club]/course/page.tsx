import Link from "@/components/ui/Link";
import { requireMember } from "@/lib/data";
import { can } from "@/lib/permissions";
import { teeSets } from "@/lib/scores";
import { courseHoles, gpsPrefs } from "@/lib/course-data";
import { formatDistance, greenMiddle, haversine, holeReady } from "@/lib/course";

export default async function CoursePage({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const { club, member } = await requireMember(slug);
  const [holes, tees, prefs] = await Promise.all([courseHoles(club.id), teeSets(club.id), gpsPrefs(member.id)]);
  const ready = holes.filter(holeReady);
  const par = tees[0]?.par;

  return (
    <div className="mx-auto max-w-lg">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Course</h1>
          <p className="text-sm text-neutral-600">Pick a hole for the map and live distances to the green.</p>
        </div>
        {can(member, "teesheet") && (
          <Link href={`/${slug}/staff/pace`} className="btn-quiet whitespace-nowrap">Pace of play</Link>
        )}
      </div>

      {!ready.length ? (
        <p className="card mt-4 p-4 text-neutral-600">
          The club hasn&apos;t mapped the course yet.
          {member.role === "admin" && (
            <>
              {" "}
              <Link href={`/${slug}/admin/course`} className="underline">Map the course</Link>
            </>
          )}
        </p>
      ) : (
        <ul className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-6">
          {ready.map((h) => {
            const m = greenMiddle(h);
            const len = h.tees[0] && m ? haversine(h.tees[0], m) : null;
            return (
              <li key={h.hole}>
                <Link href={`/${slug}/course/${h.hole}`} className="card block p-3 text-center hover:border-brand">
                  <span className="block text-2xl font-semibold">{h.hole}</span>
                  <span className="block text-xs text-neutral-500">
                    {par ? `Par ${par[h.hole - 1]}` : "Hole"}
                    {len ? ` · ${formatDistance(len, prefs.unit)}` : ""}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {member.role === "admin" && ready.length > 0 && (
        <p className="mt-4 text-sm">
          <Link href={`/${slug}/admin/course`} className="text-neutral-600 underline">Edit the course map</Link>
        </p>
      )}
    </div>
  );
}
