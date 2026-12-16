import { postPosition } from "@/lib/course-actions";

// The player's position every 30 s on the hole map (pace of play, group ahead). A plain request, lighter on the
// server than a server action.
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const { club, lat, lng, accuracy } = (await req.json()) as { club: string; lat: number; lng: number; accuracy?: number | null };
    return Response.json(await postPosition(String(club ?? ""), { lat, lng, accuracy }), { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Not signed in." }, { status: 401 });
  }
}
