import { currentMember, getClub } from "@/lib/data";
import { can } from "@/lib/permissions";
import { daySheet } from "@/lib/booking-data";
import { toCsv } from "@/lib/booking";
import { clubNow } from "@/lib/time";

/** The day's tee sheet as a CSV that opens in Excel. */
export async function GET(req: Request, { params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const club = await getClub(slug);
  const { member } = club ? await currentMember(slug) : { member: null };
  if (!club || !can(member, "teesheet")) return new Response("Not allowed", { status: 403 });
  const d = new URL(req.url).searchParams.get("date") ?? "";
  const date = /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : clubNow(club.timezone).date;
  const lines = await daySheet(club, date);
  const csv = toCsv([
    ["Date", "Time", "Hole", "Players", "Holes", "Buggies", "Caddies", "Booked by", "Note"],
    ...lines.map((l) => [date, l.time, l.tee, l.players, l.holes, l.buggies || "", l.caddies || "", l.bookedBy, l.note]),
  ]);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${club.slug}-tee-sheet-${date}.csv"`,
    },
  });
}
