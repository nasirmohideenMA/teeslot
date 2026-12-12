import { getClub } from "@/lib/data";
import { clubManifest } from "@/lib/app-icons";

/** Per-club web app manifest: the app installs with the club's name, colour and logo. */
export async function GET(_: Request, { params }: { params: Promise<{ club: string }> }) {
  const club = await getClub((await params).club);
  if (!club) return new Response("Not found", { status: 404 });
  return new Response(JSON.stringify(clubManifest(club)), {
    headers: { "content-type": "application/manifest+json", "cache-control": "public, max-age=3600" },
  });
}
