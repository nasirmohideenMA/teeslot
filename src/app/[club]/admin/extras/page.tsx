import { requireMember } from "@/lib/data";
import BookingSettingsForm from "@/components/booking/BookingSettingsForm";
import { PageHead } from "@/components/ui/Rows";

export default async function BookingExtras({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const { club } = await requireMember(slug, ["admin"]);
  return (
    <div className="mx-auto max-w-lg">
      <PageHead title="Guests, juniors, buggies" back={{ href: `/${slug}/admin`, label: "Club settings" }} />
      <BookingSettingsForm slug={slug} rules={club.rules} />
    </div>
  );
}
