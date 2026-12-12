import { getClub, currentMember } from "@/lib/data";
import { can } from "@/lib/permissions";
import { coachStatements } from "@/lib/extras-data";
import { toCsv } from "@/lib/extras";
import { clubNow } from "@/lib/time";

/** Monthly coach pay as a CSV: one summary line per coach, then every lesson and session. */
export async function GET(req: Request, { params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const club = await getClub(slug);
  const { member } = club ? await currentMember(slug) : { member: null };
  if (!club || !can(member, "academy")) return new Response("Not allowed", { status: 403 });
  const today = clubNow(club.timezone).date;
  const m = new URL(req.url).searchParams.get("month") ?? "";
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(m) ? m : today.slice(0, 7);
  const rupees = (p: number) => (p / 100).toFixed(2);
  const rows: unknown[][] = [["Coach", "Line", "Date", "Detail", "Fee", "Coach pay"]];
  for (const s of await coachStatements(club, month, today)) {
    rows.push([s.coach.name, "Lessons total", month, `${s.pay.lessons} lessons`, rupees(s.pay.lessonFees), rupees(s.pay.lessonPay)]);
    rows.push([s.coach.name, "Academy total", month, `${s.pay.sessions} sessions`, rupees(s.pay.academyFees), rupees(s.pay.sessionPay)]);
    rows.push([s.coach.name, "TOTAL", month, "", "", rupees(s.pay.total)]);
    for (const l of s.lessons) rows.push([s.coach.name, "Lesson", l.date, `${l.time} ${l.client}${l.status === "cancelled" ? " (late cancellation)" : ""}`, rupees(l.fee), ""]);
    for (const x of s.sessions) rows.push([s.coach.name, "Academy session", x.date, x.batch, "", ""]);
  }
  return new Response(toCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${club.slug}-coach-pay-${month}.csv"`,
    },
  });
}
