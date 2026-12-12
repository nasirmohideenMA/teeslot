import { db } from "@/lib/db";
import { currentMember, getClub } from "@/lib/data";

/** An applicant's uploaded document, for the secretary only. */
export async function GET(_: Request, { params }: { params: Promise<{ club: string; docId: string }> }) {
  const { club: slug, docId } = await params;
  const club = await getClub(slug);
  const { member } = club ? await currentMember(slug) : { member: null };
  if (!club || member?.role !== "admin") return new Response("Not allowed", { status: 403 });
  if (!/^[0-9a-f-]{36}$/.test(docId)) return new Response("Not found", { status: 404 });
  const [d] = await db()`select filename, mime, data from application_documents where id = ${docId} and club_id = ${club.id}`;
  if (!d) return new Response("Not found", { status: 404 });
  const name = String(d.filename).replace(/[^\w.\- ]/g, "_");
  return new Response(new Uint8Array(d.data as Buffer), {
    headers: {
      "Content-Type": d.mime,
      "Content-Disposition": `inline; filename="${name}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
