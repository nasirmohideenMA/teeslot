import { db } from "@/lib/db";
import { getClub, currentMember } from "@/lib/data";

/** A notice's picture, for signed-in members only. */
export async function GET(_: Request, { params }: { params: Promise<{ club: string; id: string }> }) {
  const { club: slug, id } = await params;
  const club = await getClub(slug);
  const { member } = club ? await currentMember(slug) : { member: null };
  if (!club || !member || !/^[0-9a-f-]{36}$/.test(id)) return new Response("Not found", { status: 404 });
  const [n] = await db()`select image, image_type from notices where id = ${id} and club_id = ${club.id} and image is not null`;
  if (!n) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(n.image as Buffer), {
    headers: { "Content-Type": n.image_type as string, "Cache-Control": "private, max-age=86400" },
  });
}
