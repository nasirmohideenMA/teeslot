import { currentMember, getClub } from "@/lib/data";
import { can } from "@/lib/permissions";
import { guestMonths, monthRows } from "@/lib/booking-data";
import { DAY_NAMES_LONG, summarize, toCsv } from "@/lib/booking";
import { clubNow } from "@/lib/time";

/** The monthly summary as a CSV that opens in Excel. */
export async function GET(req: Request, { params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const club = await getClub(slug);
  const { member } = club ? await currentMember(slug) : { member: null };
  if (!club || !can(member, "reports")) return new Response("Not allowed", { status: 403 });
  const m = new URL(req.url).searchParams.get("month") ?? "";
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(m) ? m : clubNow(club.timezone).date.slice(0, 7);
  const [rows, guests] = await Promise.all([monthRows(club.id, month), guestMonths(club.id, month)]);
  const s = summarize(rows);
  const rupees = (p: number) => (p / 100).toFixed(2);
  const csv = toCsv([
    [`${club.name} monthly summary`, month],
    [],
    ["Rounds played", s.rounds],
    ["Bookings", s.bookings],
    ["Guests", s.guests],
    ["Guest fees (Rs, incl. GST)", rupees(s.guestFees)],
    [],
    ["Hour", "Rounds"],
    ...s.byHour.map((h) => [`${String(h.hour).padStart(2, "0")}:00`, h.rounds]),
    [],
    ["Day", "Rounds"],
    ...s.byWeekday.map((d) => [DAY_NAMES_LONG[d.day], d.rounds]),
    [],
    ["Month", "Guests", "Guest fees (Rs, incl. GST)"],
    ...guests.map((g) => [g.month, g.guests, rupees(g.fees)]),
  ]);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${club.slug}-summary-${month}.csv"`,
    },
  });
}
