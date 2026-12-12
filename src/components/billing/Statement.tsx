import Link from "next/link";
import type { Charge, Payment } from "@/lib/ledger";
import { formatMoney } from "@/lib/billing";

const METHOD: Record<string, string> = { cash: "Cash", cheque: "Cheque", upi: "UPI", card: "Card", online: "Online" };

/** Charges and payments, newest first, in one list. */
export default function Statement({
  slug,
  charges,
  payments,
  actions,
}: {
  slug: string;
  charges: Charge[];
  payments: Payment[];
  actions?: (c: Charge) => React.ReactNode;
}) {
  type Row = { at: string; key: string; node: React.ReactNode };
  const rows: Row[] = [
    ...charges.map((c) => ({
      at: c.created_at,
      key: c.id,
      node: (
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="font-medium">{c.description}</div>
            <div className="text-xs text-neutral-500">
              <Link href={`/${slug}/invoices/${c.id}`} className="underline">{c.doc_no}</Link>
              {" · "}
              {new Date(c.created_at).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })}
              {c.member_name && c.member_id !== c.account_id ? ` · ${c.member_name}` : ""}
              {c.credited ? " · credited" : ""}
            </div>
            {actions?.(c)}
          </div>
          <div className={`whitespace-nowrap font-medium ${c.total < 0 ? "text-green-700" : ""}`}>
            {c.total < 0 ? `− ${formatMoney(-c.total)}` : formatMoney(c.total)}
          </div>
        </div>
      ),
    })),
    ...payments.map((p) => ({
      at: p.created_at,
      key: p.id,
      node: (
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="font-medium">Payment · {METHOD[p.method] ?? p.method}</div>
            <div className="text-xs text-neutral-500">
              {new Date(p.created_at).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })}
              {p.reference ? ` · ${p.reference}` : ""}
              {p.recorded_by_name && p.method !== "online" ? ` · by ${p.recorded_by_name}` : ""}
            </div>
          </div>
          <div className="whitespace-nowrap font-medium text-green-700">− {formatMoney(p.amount)}</div>
        </div>
      ),
    })),
  ].sort((a, b) => String(b.at).localeCompare(String(a.at)));

  if (!rows.length) return <p className="mt-3 text-sm text-neutral-600">Nothing on this account yet.</p>;
  return (
    <ul className="card mt-3 divide-y divide-neutral-100">
      {rows.map((r) => (
        <li key={r.key} className="p-3 text-sm">{r.node}</li>
      ))}
    </ul>
  );
}
