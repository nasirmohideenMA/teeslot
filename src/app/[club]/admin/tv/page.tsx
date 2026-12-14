import { requireMember } from "@/lib/data";
import { regenerateTvKey } from "@/lib/booking-actions";
import { baseUrl } from "@/lib/booking-data";
import TvLinkCard from "@/components/competitions/TvLinkCard";
import TvScreenCard from "@/components/competitions/TvScreenCard";
import { PageHead } from "@/components/ui/Rows";

/** Secret links for the clubhouse TV screens (no sign-in needed). */
export default async function TvLinks({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const { club } = await requireMember(slug, ["admin"]);
  const tvUrl = `${await baseUrl()}/${slug}/tv?key=${club.tv_key}`;
  return (
    <div className="mx-auto max-w-lg">
      <PageHead title="TV screens" back={{ href: `/${slug}/admin`, label: "Club settings" }} sub="Keep these links private." />
      <h2 className="section-title">Tee sheet</h2>
      <TvScreenCard title="Next on the tee and today's leaderboard" url={tvUrl}>
        <form action={regenerateTvKey.bind(null, slug)}>
          <button className="btn-quiet">New link (old one stops)</button>
        </form>
      </TvScreenCard>
      <h2 className="section-title">Competition leaderboard</h2>
      <TvLinkCard slug={slug} clubId={club.id} />
    </div>
  );
}
