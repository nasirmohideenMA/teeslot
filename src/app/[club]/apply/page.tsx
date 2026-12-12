import { getClubOr404 } from "@/lib/data";
import { applyCategories, membershipSettings } from "@/lib/membership-data";
import ApplyForm from "@/components/membership/ApplyForm";

export default async function ApplyPage({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const club = await getClubOr404(slug);
  const [settings, categories] = await Promise.all([membershipSettings(club.id), applyCategories(club)]);
  return (
    <div className="mx-auto max-w-lg">
      <h1 className="text-xl font-semibold">Apply for membership</h1>
      {!settings.open ? (
        <p className="mt-2 text-neutral-600">The club is not taking applications right now. Please contact the club office.</p>
      ) : (
        <>
          <p className="mt-1 text-sm text-neutral-600">
            {settings.intro || `Fill this in to apply to join ${club.name}. You will need two members to propose and second you.`}
          </p>
          <ApplyForm slug={slug} categories={categories} docs={settings.requiredDocs} />
        </>
      )}
    </div>
  );
}
