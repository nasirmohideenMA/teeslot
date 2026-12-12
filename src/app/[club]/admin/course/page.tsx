import Link from "next/link";
import { requireMember } from "@/lib/data";
import { courseHoles, paceMinutes } from "@/lib/course-data";
import CourseEditor from "@/components/course/CourseEditor";
import PaceForm from "@/components/course/PaceForm";

export default async function CourseMapAdmin({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const { club } = await requireMember(slug, ["admin"]);
  const [holes, pace] = await Promise.all([courseHoles(club.id), paceMinutes(club.id)]);

  return (
    <div className="space-y-4">
      <div>
        <Link href={`/${slug}/admin`} className="text-sm text-neutral-600">← Club settings</Link>
        <h1 className="mt-2 text-xl font-semibold">Course map</h1>
        <p className="mt-1 text-sm text-neutral-600">
          Mark each hole on the satellite picture: the tees, the front, middle and back of the green, and the bunkers, water
          and dogleg corners players want distances to. Members see these on the Course screen. Best done on a computer.
        </p>
      </div>
      <CourseEditor slug={slug} initial={holes} paceMinutes={pace} />
      <div className="max-w-md">
        <PaceForm slug={slug} minutes={pace} />
      </div>
    </div>
  );
}
