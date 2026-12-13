import Link from "next/link";
import { requireMember } from "@/lib/data";
import { courseHoles, paceMinutes } from "@/lib/course-data";
import { teeSets } from "@/lib/scores";
import CourseEditor from "@/components/course/CourseEditor";
import PaceForm from "@/components/course/PaceForm";

export default async function CourseMapAdmin({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const { club } = await requireMember(slug, ["admin"]);
  const [holes, pace, tees] = await Promise.all([courseHoles(club.id), paceMinutes(club.id), teeSets(club.id)]);
  const teeNames = tees.length ? tees.map((t) => t.name) : undefined;

  return (
    <div className="space-y-4">
      <div>
        <Link href={`/${slug}/admin`} className="text-sm text-neutral-600">← Club settings</Link>
        <h1 className="mt-2 text-xl font-semibold">Course map</h1>
        <p className="mt-1 text-sm text-neutral-600">
          Walk the course with your phone and record each tee and green where you stand, or mark them on the satellite
          picture at a desk. Members see these on the Course screen.
        </p>
      </div>
      <CourseEditor slug={slug} initial={holes} paceMinutes={pace} teeNames={teeNames} />
      <div className="max-w-md">
        <PaceForm slug={slug} minutes={pace} />
      </div>
    </div>
  );
}
