import Link from "next/link";
import { notFound } from "next/navigation";
import { getClubOr404 } from "@/lib/data";
import { applicationByToken } from "@/lib/membership-data";
import { statusText } from "@/lib/membership";
import { getAccount } from "@/lib/ledger";
import { formatMoney } from "@/lib/billing";
import { razorpayEnabled } from "@/lib/razorpay";
import { clubNow, formatDate } from "@/lib/time";
import ApplicantPay from "@/components/membership/ApplicantPay";

/** The applicant's own status page, opened from the link in their WhatsApp. No sign-in. */
export default async function ApplicationStatus({
  params,
  searchParams,
}: {
  params: Promise<{ club: string; token: string }>;
  searchParams: Promise<{ new?: string }>;
}) {
  const { club: slug, token } = await params;
  const isNew = (await searchParams).new === "1";
  const club = await getClubOr404(slug);
  const a = await applicationByToken(club.id, token);
  if (!a) notFound();
  const due = a.member_id ? Math.max(0, (await getAccount(club, a.member_id, clubNow(club.timezone).date)).status.balance) : 0;
  const step = (label: string, state: string) => (
    <li className="flex justify-between gap-2 p-3">
      <span>{label}</span>
      <span className={state === "Done" || state === "Signed" ? "text-green-700" : state === "Declined" ? "text-red-700" : "text-neutral-500"}>{state}</span>
    </li>
  );
  const sponsor = (s: string) => (s === "approved" ? "Signed" : s === "declined" ? "Declined" : "Waiting");

  return (
    <div className="mx-auto max-w-lg">
      {isNew && <p className="rounded-lg bg-green-50 p-3 text-sm text-green-800">Application sent. Keep this page: the link is also in your WhatsApp.</p>}
      <h1 className="mt-3 text-xl font-semibold">Your membership application</h1>
      <p className="text-sm text-neutral-600">
        {a.name} · {a.category} · sent {formatDate(a.created_at.slice(0, 10), "long")}
      </p>
      <div className="card mt-4 p-4">
        <div className="text-sm text-neutral-500">Status</div>
        <div className="text-2xl font-semibold">{statusText(a)}</div>
      </div>
      <ul className="card mt-3 divide-y divide-neutral-100 text-sm">
        {step("Application and documents", "Done")}
        {step(`Proposer: ${a.proposer_name}`, sponsor(a.proposer_status))}
        {step(`Seconder: ${a.seconder_name}`, sponsor(a.seconder_status))}
        {step("Committee", a.status === "approved" ? "Done" : a.status === "declined" && a.proposer_status !== "declined" && a.seconder_status !== "declined" ? "Declined" : "Waiting")}
      </ul>
      {a.status === "declined" && a.decision_note && <p className="mt-3 text-sm text-neutral-600">{a.decision_note}</p>}
      {a.status === "approved" && (
        <div className="card mt-4 space-y-3 p-4">
          <p className="font-medium text-green-800">Welcome to {club.name}!</p>
          {due > 0 ? (
            <>
              <p className="text-sm">Your joining fee of <strong>{formatMoney(due)}</strong> (with GST) is due.</p>
              {razorpayEnabled() ? (
                <ApplicantPay slug={slug} token={token} due={due} />
              ) : (
                <p className="text-sm text-neutral-600">Please pay at the club office by cash, cheque or UPI.</p>
              )}
            </>
          ) : (
            a.joining_charge_id && <p className="text-sm text-green-800">Your joining fee is paid. Thank you.</p>
          )}
          <Link href={`/${slug}/login`} className="btn-quiet">Sign in with your mobile number</Link>
        </div>
      )}
    </div>
  );
}
