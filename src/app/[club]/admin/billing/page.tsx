import { clubMembers, requireMember } from "@/lib/data";
import BillingSettingsForm from "@/components/billing/BillingSettingsForm";
import { PageHead } from "@/components/ui/Rows";

export default async function BillingSettings({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const { club } = await requireMember(slug, ["admin"]);
  const members = await clubMembers(club.id, true);
  const categories = [...new Set(members.filter((m) => m.role === "member").map((m) => m.category))];
  return (
    <div className="mx-auto max-w-lg">
      <PageHead title="Billing and dues" back={{ href: `/${slug}/admin`, label: "Club settings" }} />
      <BillingSettingsForm slug={slug} b={club.billing} categories={categories} />
    </div>
  );
}
