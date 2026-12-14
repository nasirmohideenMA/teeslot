import { requireMember } from "@/lib/data";
import TeeSetForm from "@/components/scores/TeeSetForm";
import { teeSets } from "@/lib/scores";
import { removeTeeSet } from "@/lib/score-actions";
import Fold from "@/components/ui/Fold";
import { LinkRow, PageHead, RowGroup } from "@/components/ui/Rows";

export default async function Tees({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const { club } = await requireMember(slug, ["admin"]);
  const tees = await teeSets(club.id);
  return (
    <div className="mx-auto max-w-lg">
      <PageHead title="Course and tees" back={{ href: `/${slug}/admin`, label: "Club settings" }} />
      <RowGroup>
        <LinkRow href={`/${slug}/admin/course`} icon="map" title="Course map and GPS" />
      </RowGroup>
      <h2 className="section-title">Tees</h2>
      {tees.length > 0 ? (
        <ul className="list">
          {tees.map((t) => (
            <li key={t.id} className="row justify-between text-sm">
              <span>
                <span className="font-medium">{t.name}</span>
                <span className="text-muted">
                  {" "}· {t.rating} / {t.slope}
                  {t.ladies_rating != null && t.ladies_slope != null ? ` · ladies ${t.ladies_rating} / ${t.ladies_slope}` : ""}
                  {" "}· par {t.par.reduce((a, b) => a + b, 0)}
                  {t.yards ? ` · ${t.yards.reduce((a, b) => a + b, 0).toLocaleString("en-IN")} yd` : ""}
                </span>
              </span>
              <form action={removeTeeSet.bind(null, slug, t.id)}>
                <button className="btn-quiet">Remove</button>
              </form>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted px-1">No tees yet. Scores need at least one set.</p>
      )}
      <Fold title="Add or update tees" open={tees.length === 0} className="mt-3">
        <TeeSetForm slug={slug} />
      </Fold>
    </div>
  );
}
