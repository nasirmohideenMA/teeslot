import { currentMember, getClub } from "@/lib/data";
import { can } from "@/lib/permissions";
import { accountsSettings, tallyData } from "@/lib/accounts-data";
import { buildTallyCsv, buildTallyXml } from "@/lib/tally";
import { clubNow } from "@/lib/time";

/** Tally import file (XML vouchers) or CSV for a date range: ?from=YYYY-MM-DD&to=YYYY-MM-DD&format=xml|csv */
export async function GET(req: Request, { params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const club = await getClub(slug);
  const { member } = club ? await currentMember(slug) : { member: null };
  if (!club || !can(member, "billing")) return new Response("Not allowed", { status: 403 });
  const url = new URL(req.url);
  const today = clubNow(club.timezone).date;
  const ok = (s: string | null) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null);
  const to = ok(url.searchParams.get("to")) ?? today;
  const from = ok(url.searchParams.get("from")) ?? `${to.slice(0, 7)}-01`;
  if (from > to) return new Response("The start date is after the end date.", { status: 400 });
  const csv = url.searchParams.get("format") === "csv";
  const [s, data] = await Promise.all([accountsSettings(club.id), tallyData(club.id, club.timezone, from, to)]);
  const body = csv ? buildTallyCsv(s, data.charges, data.payments) : buildTallyXml(s, data.charges, data.payments);
  return new Response(body, {
    headers: {
      "Content-Type": csv ? "text/csv; charset=utf-8" : "application/xml; charset=utf-8",
      "Content-Disposition": `attachment; filename="${club.slug}-tally-${from}-to-${to}.${csv ? "csv" : "xml"}"`,
    },
  });
}
