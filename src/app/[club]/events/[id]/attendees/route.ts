import { getClub, currentMember } from "@/lib/data";
import { can } from "@/lib/permissions";
import { eventRsvps, getEvent } from "@/lib/events-data";
import { csvRow } from "@/lib/club-events";

/** Attendee list as a CSV for Excel. */
export async function GET(_: Request, { params }: { params: Promise<{ club: string; id: string }> }) {
  const { club: slug, id } = await params;
  const club = await getClub(slug);
  const { member } = club ? await currentMember(slug) : { member: null };
  if (!club || !can(member, "events")) return new Response("Not allowed", { status: 403 });
  const e = await getEvent(club.id, id);
  if (!e) return new Response("Not found", { status: 404 });
  const rows = await eventRsvps(e.id);
  const lines = [csvRow(["Member", "Mobile", "Family", "Guests", "People", "Amount (Rs, before GST)", "Pays"])];
  for (const r of rows)
    lines.push(
      csvRow([r.member_name, r.phone, r.family.map((f) => f.name).join("; "), r.guests.join("; "), r.people, (r.amount / 100).toFixed(2), r.pay === "online" ? "Online" : "On bill"]),
    );
  lines.push(csvRow(["Total", "", "", "", rows.reduce((n, r) => n + r.people, 0), "", ""]));
  const name = e.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "event";
  return new Response("﻿" + lines.join("\r\n"), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}-${e.event_date}.csv"` },
  });
}
