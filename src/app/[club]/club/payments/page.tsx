import { redirect } from "next/navigation";
import { requireClubUser, visitorFees } from "@/lib/extras-data";
import { razorpayEnabled } from "@/lib/razorpay";
import { formatMoney } from "@/lib/billing";
import { formatDate } from "@/lib/time";
import { PayFeeOnline } from "@/components/extras/forms";

const STATUS = { due: "To pay", paid: "Paid", void: "Cancelled", refund: "Refund due at the desk" };

/** Non-members: what they owe for lessons and the academy, and what they have paid. */
export default async function Payments({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const { club, visitor } = await requireClubUser(slug);
  if (!visitor) redirect(`/${slug}/account`); // members see their club bill
  const fees = await visitorFees(club.id, visitor.id);
  const due = fees.filter((f) => f.status === "due").reduce((n, f) => n + f.total, 0);
  const online = razorpayEnabled();

  return (
    <div className="mx-auto max-w-lg">
      <h1 className="text-xl font-semibold">Payments</h1>
      <div className="card mt-4 p-4">
        <div className="text-sm text-neutral-500">To pay</div>
        <div className="text-3xl font-semibold">{formatMoney(due)}</div>
        {due > 0 && !online && <p className="mt-1 text-sm text-neutral-600">Please pay at the club desk by cash, UPI or card.</p>}
      </div>
      <ul className="card mt-4 divide-y divide-neutral-100">
        {fees.map((f) => (
          <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
            <div>
              <div className="text-sm font-medium">{f.description}</div>
              <div className="text-xs text-neutral-500">
                {formatDate(f.created_at)} · {STATUS[f.status]}
                {f.gst ? ` · includes GST ${formatMoney(f.gst)}` : ""}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className={`font-medium ${f.status === "void" ? "text-neutral-400 line-through" : ""}`}>{formatMoney(f.total)}</span>
              {f.status === "due" && online && <PayFeeOnline slug={slug} feeId={f.id} />}
            </div>
          </li>
        ))}
        {!fees.length && <li className="p-3 text-sm text-neutral-500">Nothing yet.</li>}
      </ul>
    </div>
  );
}
