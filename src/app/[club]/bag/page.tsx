import { requireMember } from "@/lib/data";
import { memberBag, memberShotStats } from "@/lib/course-data";
import BagForm from "@/components/course/BagForm";

export default async function BagPage({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const { member } = await requireMember(slug);
  const [bag, shots] = await Promise.all([memberBag(member.id), memberShotStats(member.id)]);
  return (
    <div className="mx-auto max-w-lg">
      <h1 className="text-xl font-semibold">My bag</h1>
      <p className="text-sm text-neutral-600">Tick the clubs you carry and how far each goes. The course map uses them to suggest a club.</p>
      <BagForm slug={slug} initial={bag} shots={shots} />
    </div>
  );
}
