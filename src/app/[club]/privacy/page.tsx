import Link from "next/link";
import { currentMember } from "@/lib/data";
import PrivacyText from "@/components/booking/PrivacyText";

export default async function PrivacyPage({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const { club, member } = await currentMember(slug);
  return (
    <div className="mx-auto max-w-lg">
      <h1 className="text-xl font-semibold">Privacy</h1>
      <div className="card mt-3 p-4">
        <PrivacyText club={club.name} />
      </div>
      {member && (
        <p className="mt-4 text-sm">
          <Link href={`/${slug}/profile`} className="text-brand underline">Go to your profile</Link> to change what others see or ask for your data to be deleted.
        </p>
      )}
    </div>
  );
}
