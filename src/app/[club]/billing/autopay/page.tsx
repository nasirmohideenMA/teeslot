import Link from "@/components/ui/Link";
import { requirePermission } from "@/lib/data";
import { db } from "@/lib/db";
import { formatMoney } from "@/lib/billing";
import { SCOPE_LABELS, type Scope } from "@/lib/autopay";
import { autopayMode } from "@/lib/autopay-provider";
import { pauseMandate } from "@/lib/autopay-actions";
import { formatDate } from "@/lib/time";
import { MandateButton, RunAutopay } from "@/components/accounts/AccountsForms";

export default async function AutopayList({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const { club, member } = await requirePermission(slug, "billing");
  const [mandates, attempts] = await Promise.all([
    db()`select a.id, a.account_id, m.name, m.phone, a.scope, a.max_amount, a.status, a.mode, a.created_at::text as created_at
         from autopay_mandates a join members m on m.id = a.account_id
         where a.club_id = ${club.id} order by a.status = 'cancelled', m.name`,
    db()`select t.id, m.name, t.kind, t.period, t.amount, t.status, t.reference, t.note, t.created_at::text as created_at
         from autopay_attempts t join members m on m.id = t.account_id
         where t.club_id = ${club.id} order by t.created_at desc limit 50`,
  ]);
  const test = autopayMode() === "test";
  const badge: Record<string, string> = {
    active: "bg-green-50 text-green-800",
    pending: "bg-amber-50 text-amber-800",
    paused: "bg-neutral-100 text-neutral-700",
    cancelled: "bg-neutral-100 text-neutral-400",
  };
  return (
    <div className="space-y-6">
      <div>
        <Link href={`/${slug}/billing/accounts`} className="inline-flex min-h-11 items-center text-sm text-muted">← Accounts</Link>
        <h1 className="mt-2">UPI Autopay</h1>
        {test && (
          <p className="mt-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
            <strong>Test mode.</strong> Mandates are approved with a test button and payments are recorded without taking any money.
            Live collection needs Razorpay to be set up.
          </p>
        )}
      </div>
      <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
        <p className="text-sm text-neutral-600">Dues are collected automatically each day they fall due. You can also run it now.</p>
        <RunAutopay slug={slug} />
      </div>
      <section>
        <h2 className="font-semibold">Mandates ({mandates.filter((m) => m.status !== "cancelled").length})</h2>
        <ul className="card mt-2 divide-y divide-neutral-100 text-sm">
          {mandates.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
              <Link href={`/${slug}/billing/${m.account_id}`} className="min-w-0">
                <div className="font-medium">{m.name}</div>
                <div className="text-neutral-500">
                  {SCOPE_LABELS[m.scope as Scope]} · up to {formatMoney(m.max_amount)} · since {formatDate(m.created_at.slice(0, 10))}
                  {m.mode === "test" ? " · test" : ""}
                </div>
              </Link>
              <div className="flex items-center gap-2">
                <span className={`rounded-full px-2 py-0.5 text-xs ${badge[m.status]}`}>{m.status}</span>
                {member.role === "admin" && (m.status === "active" || m.status === "paused") && (
                  <form action={pauseMandate.bind(null, slug, m.id, m.status === "active")}>
                    <button className="btn-quiet">{m.status === "active" ? "Pause" : "Restart"}</button>
                  </form>
                )}
                {member.role === "admin" && m.status !== "cancelled" && <MandateButton slug={slug} id={m.id} kind="cancel" />}
              </div>
            </li>
          ))}
          {!mandates.length && <li className="p-3 text-neutral-500">No member has set up UPI Autopay yet. Members do it from Me › My bill.</li>}
        </ul>
      </section>
      <section>
        <h2 className="font-semibold">Recent collections</h2>
        <ul className="card mt-2 divide-y divide-neutral-100 text-sm">
          {attempts.map((t) => (
            <li key={t.id} className="flex flex-wrap justify-between gap-2 p-3">
              <span>
                <span className="font-medium">{t.name}</span>
                <span className="text-neutral-500"> · {t.kind === "dues" ? `dues ${t.period}` : `bill for ${t.period}`} · {formatDate(t.created_at.slice(0, 10))}</span>
                {t.note && <span className="block text-xs text-neutral-500">{t.note}</span>}
              </span>
              <span className={t.status === "success" ? "" : "text-red-700"}>
                {formatMoney(t.amount)} {t.status === "success" ? `· ${t.reference}` : "· failed"}
              </span>
            </li>
          ))}
          {!attempts.length && <li className="p-3 text-neutral-500">Nothing collected yet.</li>}
        </ul>
      </section>
    </div>
  );
}
