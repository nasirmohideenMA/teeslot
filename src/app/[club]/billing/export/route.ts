import { db } from "@/lib/db";
import { getClub, currentMember } from "@/lib/data";
import { financialYear } from "@/lib/billing";
import { can } from "@/lib/permissions";

/** All invoices and credit notes of a financial year as a CSV the accountant can open in Excel. */
export async function GET(req: Request, { params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const club = await getClub(slug);
  const { member } = club ? await currentMember(slug) : { member: null };
  if (!club || !can(member, "billing")) return new Response("Not allowed", { status: 403 });
  const url = new URL(req.url);
  const fy = /^\d{4}-\d{2}$/.test(url.searchParams.get("fy") ?? "") ? url.searchParams.get("fy")! : financialYear(new Date().toISOString().slice(0, 10));
  const from = `${fy.slice(0, 4)}-04-01`;
  const to = `${Number(fy.slice(0, 4)) + 1}-04-01`;
  const rows = await db()`
    select c.doc_no, to_char(c.created_at at time zone ${club.timezone}, 'YYYY-MM-DD') as date, c.kind,
           a.name, a.phone, c.description, c.amount, c.gst_rate, c.gst, c.total, o.doc_no as against
    from charges c join members a on a.id = c.account_id left join charges o on o.id = c.credit_for
    where c.club_id = ${club.id} and c.created_at >= ${from}::date and c.created_at < ${to}::date
    order by c.created_at`;
  const rupees = (p: number) => (p / 100).toFixed(2);
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const head = ["Number", "Date", "Type", "Member", "Mobile", "Description", "Taxable value", "GST %", "CGST", "SGST", "Total", "Against invoice"];
  const lines = rows.map((r) => {
    const cgst = Math.round(r.gst / 2);
    return [
      r.doc_no,
      r.date,
      r.kind === "credit_note" ? "Credit note" : "Invoice",
      r.name,
      r.phone,
      r.description,
      rupees(r.amount),
      r.gst_rate,
      rupees(cgst),
      rupees(r.gst - cgst),
      rupees(r.total),
      r.against,
    ]
      .map(esc)
      .join(",");
  });
  const csv = "﻿" + [head.map(esc).join(","), ...lines].join("\r\n");
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${club.slug}-invoices-${fy}.csv"`,
    },
  });
}
