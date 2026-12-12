import { requireMember } from "@/lib/data";
import { accountOf, getAccount } from "@/lib/ledger";
import { razorpayEnabled } from "@/lib/razorpay";
import BalanceCard from "@/components/billing/BalanceCard";
import Statement from "@/components/billing/Statement";
import PayOnline from "@/components/billing/PayOnline";
import Link from "next/link";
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
      <h1 className="text-xl font-semibold">My account</h1>
      {member.family_of && head && (
        <p className="mt-1 text-sm text-neutral-600">Your family&apos;s account, in {head.name}&apos;s name.</p>
      )}
      {toSign > 0 && (
        <Link href={`/${slug}/sponsor`} className="mt-3 block rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          {toSign === 1 ? "A membership application names you" : `${toSign} membership applications name you`} as proposer or seconder.{" "}
          <span className="underline">Sign or decline</span>
        </Link>
      )}
      <div className="mt-4">
        <BalanceCard status={status} />
      </div>
      {status.balance > 0 &&
        (razorpayEnabled() ? (
          <PayOnline slug={slug} due={status.balance} feePct={club.billing.convenienceFeePct} />
        ) : (
          <p className="mt-3 text-sm text-neutral-600">Please pay at the club desk by cash, cheque or UPI.</p>
        ))}
      {family.length > 1 && (
        <p className="mt-4 text-sm text-neutral-600">Family on this account: {family.map((f) => f.name).join(", ")}</p>
      )}
      <p className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-sm">
        <Link href={`/${slug}/profile`} className="underline">My profile, photo and privacy</Link>
        <Link href={`/${slug}/account/autopay`} className="underline">Pay dues automatically (UPI Autopay)</Link>
        <Link href={`/${slug}/sponsor`} className="underline">Applications I&apos;ve proposed</Link>
      </p>
      <h2 className="mt-6 font-semibold">Statement</h2>
      <Statement slug={slug} charges={charges} payments={payments} />
    </div>
  );
}
