import { headers } from "next/headers";
import Link from "next/link";
import { tvKey } from "@/lib/tournaments";
import { newTvKey } from "@/lib/tournament-actions";

/** Club settings: the secret link for the clubhouse TV leaderboard. */
export default async function TvLinkCard({ slug, clubId }: { slug: string; clubId: string }) {
  const key = await tvKey(clubId);
  const h = await headers();
  const url = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}/${slug}/tv/leaderboard?key=${key}`;
  return (
    <div className="card mt-3 space-y-2 p-4 text-sm">
      <p className="text-neutral-600">
        Open this link on the clubhouse TV for a live leaderboard of the day&apos;s competition. Anyone with the link can see it, so keep it to the TV.{" "}
        <Link href={`/${slug}/competitions`} className="underline">Manage competitions</Link>
      </p>
      <a href={url} target="_blank" rel="noreferrer" className="block break-all font-mono text-xs text-brand underline">{url}</a>
      <form action={newTvKey.bind(null, slug)}>
        <button className="btn-quiet">Make a new link (the old one stops working)</button>
      </form>
    </div>
  );
}
