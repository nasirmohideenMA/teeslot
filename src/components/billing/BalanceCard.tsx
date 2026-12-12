import type { AccountStatus } from "@/lib/billing";
import { formatMoney } from "@/lib/billing";

export default function BalanceCard({ status }: { status: AccountStatus }) {
  const owed = status.balance > 0;
  return (
    <div className="card p-4">
      <div className="text-sm text-neutral-500">{owed ? "Amount due" : status.balance < 0 ? "In credit" : "Balance"}</div>
      <div className="text-3xl font-semibold">{formatMoney(Math.abs(status.balance))}</div>
      {status.overdueDues > 0 && (
        <p className="mt-2 text-sm text-red-700">Overdue dues: {formatMoney(status.overdueDues)}</p>
      )}
      {status.blocked && (
        <p className="mt-2 rounded-lg bg-red-50 p-2 text-sm text-red-700">{status.blocked} Booking is paused until it is paid.</p>
      )}
    </div>
  );
}
