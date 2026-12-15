import Icon from "@/components/ui/Icon";
import Link from "@/components/ui/Link";
import { requireMember } from "@/lib/data";
import { db } from "@/lib/db";
import { accountOf } from "@/lib/ledger";
import { formatMoney, gstOn, rupeesToPaise } from "@/lib/billing";
import { SCOPE_LABELS, type Scope } from "@/lib/autopay";
import { autopayMode } from "@/lib/autopay-provider";
import { formatDate } from "@/lib/time";
import { MandateButton, MandateForm } from "@/components/accounts/AccountsForms";

export default async function MyAutopay({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const { club, member } = await requireMember(slug);
  const accountId = accountOf(member);
  const [[m], attempts] = await Promise.all([
    db()`select id, scope, max_amount, status, mode, upi_id, created_at::text as created_at from autopay_mandates
         where account_id = ${accountId} and status <> 'cancelled'`,
    db()`select id, kind, period, amount, status, reference, created_at::text as created_at from autopay_attempts
         where account_id = ${accountId} order by created_at desc limit 12`,
  ]);
  const test = autopayMode() === "test";
  const yearly = club.billing.fees[member.category]?.yearly ?? 0;
  const dues = rupeesToPaise(yearly);
  const suggested = dues ? Math.ceil((dues + gstOn(dues, club.billing.gstRate)) / 100000) * 100000 : 1500000;

  return (
    <div className="mx-auto max-w-lg">
      <Link href={`/${slug}/account`} className="-ml-1 inline-flex min-h-11 items-center gap-1 text-sm text-muted hover:text-ink"><Icon name="back" className="size-4" />My bill</Link>
      <h1 className="mt-2">UPI Autopay</h1>
      <p className="text-sm text-muted">Dues paid from your bank by UPI. Cancel any time.</p>
      {test && (
        <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          <strong>Test mode:</strong> this is a trial of UPI Autopay. No money will be taken from your bank.
        </p>
      )}

      {accountId !== member.id ? (
        <p className="card mt-4 p-4 text-sm text-muted">UPI Autopay is set up by the member who pays your family&apos;s bill.</p>
      ) : !m ? (
        <div className="mt-4">
          <MandateForm slug={slug} suggestedMax={suggested} />
        </div>
      ) : (
        <div className="card mt-4 space-y-3 p-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="font-medium">{SCOPE_LABELS[m.scope as Scope]}</div>
              <div className="text-sm text-muted">
                Up to {formatMoney(m.max_amount)} at a time{m.upi_id ? ` · ${m.upi_id}` : ""} · set up {formatDate(m.created_at.slice(0, 10))}
              </div>
            </div>
            <span className="shrink-0 rounded-full bg-sunken/60 px-2 py-0.5 text-xs">
              {m.status === "active" ? "On" : m.status === "pending" ? "Waiting for approval" : "Paused by the club"}
            </span>
          </div>
          {m.status === "pending" && test && (
            <>
              <p className="text-sm text-muted">In real use you would now approve this in your UPI app (GPay, PhonePe, Paytm or your bank&apos;s app).</p>
              <MandateButton slug={slug} id={m.id} kind="approve" />
            </>
          )}
          <MandateButton slug={slug} id={m.id} kind="cancel" />
        </div>
      )}

      {attempts.length > 0 && (
        <>
          <h2 className="mt-6 font-semibold">Payments by UPI Autopay</h2>
          <ul className="card mt-2 divide-y divide-neutral-100 text-sm">
            {attempts.map((t) => (
              <li key={t.id} className="flex justify-between gap-2 p-3">
                <span>
                  {formatDate(t.created_at.slice(0, 10))} · {t.kind === "dues" ? "Yearly dues" : `Bill for ${t.period}`}
                </span>
                <span className={t.status === "success" ? "" : "text-red-700"}>
                  {formatMoney(t.amount)}
                  {t.status === "success" ? "" : " failed"}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
