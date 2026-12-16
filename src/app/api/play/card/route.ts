import { fetchCard } from "@/lib/play-actions";

// The live scorecard, for phones checking every few seconds during a round. A plain request is much lighter on the
// server than calling the server action (which runs the page machinery each time), and this is the call a round
// makes most often.
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const u = new URL(req.url);
  const slug = u.searchParams.get("club") ?? "";
  const group = u.searchParams.get("g") ?? "";
  try {
    const card = await fetchCard(slug, group);
    return Response.json({ card }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ card: null }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }
}
