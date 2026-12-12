import Link from "next/link";
import { notFound } from "next/navigation";
import { requireMember } from "@/lib/data";
import { getApplication } from "@/lib/membership-data";
import { statusText } from "@/lib/membership";
import { formatMoney, rupeesToPaise } from "@/lib/billing";
import { formatDate } from "@/lib/time";
import { CommitteeForm } from "@/components/membership/MembershipButtons";

export default async function ApplicationPage({ params }: { params: Promise<{ club: string; id: string }> }) {
  const { club: slug, id } = await params;
  const { club } = await requireMember(slug, ["admin"]);
  const a = await getApplication(club.id, id);
  if (!a) notFound();
  const fee = club.billing.fees[a.category]?.joining ?? 0;
  const row = (k: string, v: React.ReactNode) => (
    <div className="grid grid-cols-[9rem_1fr] gap-2 p-3">
      <dt className="text-neutral-500">{k}</dt>
      <dd>{v}</dd>
    </div>
  );
  const sponsor = (s: string) => (s === "approved" ? "signed" : s === "declined" ? "declined" : "waiting");
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Link href={`/${slug}/admin/applications`} className="text-sm text-neutral-600">← Applications</Link>
      <div>
        <h1 className="text-xl font-semibold">{a.name}</h1>
        <p className="text-sm text-neutral-600">{statusText(a)}</p>
      </div>
      <dl className="card divide-y divide-neutral-100 text-sm">
        {row("Applying for", `${a.category}${fee ? ` · joining fee ${formatMoney(rupeesToPaise(fee))} + GST` : " · no joining fee set in billing"}`)}
        {row("Mobile", a.phone)}
        {row("Email", a.email ?? "–")}
        {row("Date of birth", a.date_of_birth ? a.date_of_birth.split("-").reverse().join("/") : "–")}
        {row("Occupation", a.occupation ?? "–")}
        {row("Address", <span className="whitespace-pre-line">{a.address}</span>)}
        {row("Proposer", `${a.proposer_name} (${sponsor(a.proposer_status)})`)}
        {row("Seconder", `${a.seconder_name} (${sponsor(a.seconder_status)})`)}
        {row("Sent", formatDate(a.created_at.slice(0, 10), "long"))}
        {a.decision_note && row("Note", a.decision_note)}
        {a.member_id && row("Member account", <Link className="underline" href={`/${slug}/billing/${a.member_id}`}>Open billing</Link>)}
      </dl>
      <section>
        <h2 className="font-semibold">Documents</h2>
        <ul className="card mt-2 divide-y divide-neutral-100 text-sm">
          {a.docs.map((d) => (
            <li key={d.id} className="flex justify-between gap-2 p-3">
              <span>{d.doc_name}</span>
              <a className="underline" href={`/${slug}/admin/applications/doc/${d.id}`} target="_blank" rel="noreferrer">
                {d.filename} ({Math.ceil(d.size / 1024)} KB)
              </a>
            </li>
          ))}
          {!a.docs.length && <li className="p-3 text-neutral-500">No documents.</li>}
        </ul>
      </section>
      {(a.status === "committee" || a.status === "sponsors") && <CommitteeForm slug={slug} appId={a.id} canApprove={a.status === "committee"} />}
    </div>
  );
}
