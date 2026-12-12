import { db } from "@/lib/db";
import { getClub } from "@/lib/data";

/** The sponsor's logo, stored in the database. */
export async function GET(_: Request, { params }: { params: Promise<{ club: string; id: string }> }) {
  const { club: slug, id } = await params;
  const club = await getClub(slug);
  if (!club || !/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });
  const [row] = await db()`select sponsor_logo, sponsor_logo_type from competitions where id = ${id} and club_id = ${club.id}`;
  if (!row?.sponsor_logo) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(row.sponsor_logo as Buffer), {
    headers: {
      "Content-Type": row.sponsor_logo_type as string,
      "Cache-Control": "public, max-age=300",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
