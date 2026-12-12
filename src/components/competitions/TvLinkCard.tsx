import { headers } from "next/headers";
import { tvKey } from "@/lib/tournaments";
import { newTvKey } from "@/lib/tournament-actions";

/** Club settings: the secret link for the clubhouse TV leaderboard. */
export default async function TvLinkCard({ slug, clubId }: { slug: string; clubId: string }) {
  const key = await tvKey(clubId);
  const h = await headers();
  const url = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}/${slug}/tv/leaderboard?key=${key}`;
  return (
    <div className="card space-y-3 p-4 text-sm">
      <a href={url} target="_blank" rel="noreferrer" className="block break-all font-mono text-xs text-brand underline">{url}</a>
      <form action={newTvKey.bind(null, slug)}>
        <button className="btn-quiet">New link (old one stops)</button>
      </form>
    </div>
  );
}
