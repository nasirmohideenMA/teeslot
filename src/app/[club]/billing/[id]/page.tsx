import Link from "@/components/ui/Link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/data";
import { getAccount } from "@/lib/ledger";
import { formatMoney } from "@/lib/billing";
import BalanceCard from "@/components/billing/BalanceCard";
import Statement from "@/components/billing/Statement";
import { AddChargeForm, CreditNoteForm, PaymentForm } from "@/components/billing/StaffForms";

export default async function MemberBilling({ params }: { params: Promise<{ club: string; id: string }> }) {
  const { club: slug, id } = await params;
  const { club, member, now } = await requirePermission(slug, "billing");
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [m] = await db()`select id, name, phone, category, family_of from members where id = ${id} and club_id = ${club.id}`;
  if (!m) notFound();
  const accountId = (m.family_of as string | null) ?? (m.id as string);
  const { charges, payments, family, status } = await getAccount(club, accountId, now.date);
  const head = family.find((f) => f.id === accountId);
  const admin = member.role === "admin";
  const fee = club.billing.fees[m.category];

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section>
        <Link href={`/${slug}/billing`} className="inline-flex min-h-11 items-center text-sm text-muted">← Billing</Link>
        <h1 className="mt-2">{head?.name ?? m.name}</h1>
        <p className="text-sm text-neutral-600">
          {head?.phone} · {head?.category}
          {family.length > 1 ? ` · family: ${family.filter((f) => f.id !== accountId).map((f) => f.name).join(", ")}` : ""}
        </p>
        <div className="mt-4">
          <BalanceCard status={status} />
        </div>
        <h2 className="mt-6 font-semibold">Statement</h2>
        <Statement
          slug={slug}
          charges={charges}
          payments={payments}
          actions={admin ? (c) => (c.kind !== "credit_note" && !c.credited ? <CreditNoteForm slug={slug} chargeId={c.id} /> : null) : undefined}
        />
      </section>
      <section className="space-y-4">
        <PaymentForm slug={slug} accountId={accountId} due={Math.max(0, status.balance)} />
        {admin && (
          <AddChargeForm
            slug={slug}
            members={family.map((f) => ({ id: f.id, name: f.name }))}
            joiningHint={fee ? `${m.category}: ${formatMoney(fee.joining * 100)} + GST` : "No joining fee set for this category"}
          />
        )}
      </section>
    </div>
  );
}
