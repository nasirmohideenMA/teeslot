import { requireMember } from "@/lib/data";
import ClubSettingsForm from "@/components/ClubSettingsForm";
import { PageHead } from "@/components/ui/Rows";

export default async function BookingRules({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const { club } = await requireMember(slug, ["admin"]);
  return (
    <div className="mx-auto max-w-lg">
      <PageHead title="Tee times and booking rules" back={{ href: `/${slug}/admin`, label: "Club settings" }} />
      <ClubSettingsForm
        slug={slug}
        club={{ name: club.name, brandColor: club.brand_color, deskPhone: club.desk_phone ?? "" }}
        rules={club.rules}
        parts={["times", "rules", "fees"]}
      />
    </div>
  );
}
