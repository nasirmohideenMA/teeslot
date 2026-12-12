import { requireMember } from "@/lib/data";
import ClubSettingsForm from "@/components/ClubSettingsForm";
import { PageHead } from "@/components/ui/Rows";
import { setConsentRequired } from "@/lib/actions";
import { db } from "@/lib/db";

export default async function ClubDetails({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const { club } = await requireMember(slug, ["admin"]);
  const [c] = await db()`select count(*) filter (where consent_at is not null)::int as agreed, count(*)::int as total
    from members where club_id = ${club.id} and active`;
  return (
    <div className="mx-auto max-w-lg">
      <PageHead title="Club details and privacy" back={{ href: `/${slug}/admin`, label: "Club settings" }} />
      <ClubSettingsForm
        slug={slug}
        club={{ name: club.name, brandColor: club.brand_color, deskPhone: club.desk_phone ?? "" }}
        rules={club.rules}
        parts={["club"]}
      />
      <section className="card mt-6 p-4" data-testid="consent-switch">
        <h2 className="font-semibold">Privacy consent</h2>
        <form action={setConsentRequired.bind(null, slug)} className="mt-2 space-y-3">
          <label className="flex min-h-11 items-start gap-3 text-sm">
            <input type="checkbox" name="consent" defaultChecked={club.consent_required} className="mt-0.5 size-5 shrink-0" />
            <span>
              Ask for privacy consent at first sign-in
              <span className="block text-muted">Turn on at rollout. Each person is asked once.</span>
            </span>
          </label>
          <p className="text-xs text-muted">
            {club.consent_required ? "On." : "Off."} {c.agreed} of {c.total} people have agreed so far.
          </p>
          <button className="btn w-full sm:w-auto">Save</button>
        </form>
      </section>
    </div>
  );
}
