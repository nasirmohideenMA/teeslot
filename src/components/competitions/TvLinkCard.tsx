import { headers } from "next/headers";
import { tvKey } from "@/lib/tournaments";
import { newTvKey } from "@/lib/tournament-actions";
import TvScreenCard from "./TvScreenCard";

/** Club settings: the secret link for the clubhouse TV leaderboard. */
export default async function TvLinkCard({ slug, clubId }: { slug: string; clubId: string }) {
  const key = await tvKey(clubId);
  const h = await headers();
  const url = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}/${slug}/tv/leaderboard?key=${key}`;
  return (
    <TvScreenCard title="Full-screen competition leaderboard" url={url}>
      <form action={newTvKey.bind(null, slug)}>
        <button className="btn-quiet">New link (old one stops)</button>
      </form>
    </TvScreenCard>
  );
}
