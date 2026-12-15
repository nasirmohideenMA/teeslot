import { requireMember } from "@/lib/data";
import { accountOf, getAccount } from "@/lib/ledger";
import { razorpayEnabled } from "@/lib/razorpay";
import BalanceCard from "@/components/billing/BalanceCard";
import Statement from "@/components/billing/Statement";
import PayOnline from "@/components/billing/PayOnline";
import Link from "@/components/ui/Link";
import { LinkRow, PageHead } from "@/components/ui/Rows";
import { sponsorRequests } from "@/lib/membership-data";

export default async function MyAccount({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const { club, member, now } = await requireMember(slug);
  const accountId = accountOf(member);
  const { charges, payments, family, status } = await getAccount(club, accountId, now.date);
  const head = family.find((f) => f.id === accountId);
  const toSign = await sponsorRequests(club.id, member.id);

  return (
    <div className="mx-auto max-w-lg">
      <PageHead title="My bill" back={{ href: `/${slug}/me`, label: "Me" }} />
      {member.family_of && head && (
        <p className="-mt-3 mb-3 text-sm text-muted">Your family&apos;s account, in {head.name}&apos;s name.</p>
      )}
      {toSign > 0 && (
        <Link href={`/${slug}/sponsor`} className="mt-3 block rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          {toSign === 1 ? "A membership application names you" : `${toSign} membership applications name you`} as proposer or seconder.{" "}
          <span className="underline">Sign or decline</span>
        </Link>
      )}
      <div>
        <BalanceCard status={status} />
      </div>
      {status.balance > 0 &&
        (razorpayEnabled() ? (
          <PayOnline slug={slug} due={status.balance} feePct={club.billing.convenienceFeePct} />
        ) : (
          <p className="muted mt-3">Pay at the club desk (cash, cheque or UPI).</p>
        ))}
      {family.length > 1 && <p className="muted mt-3">Family: {family.map((f) => f.name).join(", ")}</p>}
      <div className="list mt-4">
        <LinkRow href={`/${slug}/account/autopay`} icon="card" title="Pay dues automatically" />
      </div>
      <h2 className="section-title">Statement</h2>
      <Statement slug={slug} charges={charges} payments={payments} />
    </div>
  );
}
