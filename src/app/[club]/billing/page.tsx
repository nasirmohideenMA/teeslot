import Link from "next/link";
import { requirePermission } from "@/lib/data";
import { allAccounts } from "@/lib/ledger";
import { formatMoney, financialYear } from "@/lib/billing";
import RunBilling from "@/components/billing/RunBilling";

export default async function BillingPage({
  params,
  searchParams,
}: {
  params: Promise<{ club: string }>;
  searchParams: Promise<{ q?: string; show?: string }>;
}) {
  const slug = (await params).club;
  const { q = "", show = "all" } = await searchParams;
  const { club, member, now } = await requirePermission(slug, "billing");
  const accounts = (await allAccounts(club, now.date)).filter((a) => a.active);
  const query = q.trim().toLowerCase();
  const list = accounts
    .filter((a) => !query || a.name.toLowerCase().includes(query) || a.phone.includes(query))
    .filter((a) => (show === "overdue" ? a.status.overdueDues > 0 || !!a.status.blocked : show === "due" ? a.status.balance > 0 : true));
  const totalDue = accounts.reduce((n, a) => n + Math.max(0, a.status.balance), 0);
  const overdue = accounts.filter((a) => a.status.blocked).length;
  const tab = (key: string, label: string) => (
    <Link
      href={`/${slug}/billing?show=${key}${q ? `&q=${encodeURIComponent(q)}` : ""}`}
      className={`rounded-md px-3 py-1.5 ${show === key ? "bg-brand text-white" : "text-neutral-700"}`}
    >
      {label}
    </Link>
  );

  return (
    <div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="mr-auto">
          <h1 className="text-xl font-semibold">Billing</h1>
          <p className="text-sm text-neutral-600">
            {formatMoney(totalDue)} owed to the club · {overdue} {overdue === 1 ? "member" : "members"} blocked from booking
          </p>
        </div>
        <Link className="btn-quiet" href={`/${slug}/billing/accounts`}>
          Tally export and UPI Autopay
        </Link>
        {member.role === "admin" && (
          <a className="btn-quiet" href={`/${slug}/billing/export?fy=${financialYear(now.date)}`}>
            Download invoices for accountant
          </a>
        )}
      </div>

      {member.role === "admin" && <RunBilling slug={slug} fy={financialYear(now.date)} />}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg border border-neutral-200 bg-white p-1 text-sm">
          {tab("all", "All")}
          {tab("due", "Owe money")}
          {tab("overdue", "Overdue")}
        </div>
        <form className="flex gap-2">
          <input type="hidden" name="show" value={show} />
          <input name="q" defaultValue={q} placeholder="Name or mobile" className="input py-1.5" />
          <button className="btn-quiet">Search</button>
        </form>
      </div>

      <ul className="card mt-3 divide-y divide-neutral-100">
        {list.map((a) => {
          const reminder = `Dear ${a.name}, a reminder from ${club.name}: ${formatMoney(a.status.balance)} is due on your club account. You can pay in the app or at the desk. Thank you.`;
          return (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
              <Link href={`/${slug}/billing/${a.id}`} className="min-w-0">
                <div className="font-medium">{a.name}</div>
                <div className="text-neutral-500">
                  {a.phone} · {a.category}
                  {a.status.blocked ? " · blocked" : ""}
                </div>
              </Link>
              <div className="flex items-center gap-3">
                {a.status.balance > 0 && (
                  <a
                    className="text-green-700 underline"
                    target="_blank"
                    rel="noreferrer"
                    href={`https://wa.me/91${a.phone}?text=${encodeURIComponent(reminder)}`}
                  >
                    WhatsApp reminder
                  </a>
                )}
                <span className={`font-medium ${a.status.overdueDues > 0 ? "text-red-700" : ""}`}>
                  {a.status.balance < 0 ? `${formatMoney(-a.status.balance)} credit` : formatMoney(a.status.balance)}
                </span>
              </div>
            </li>
          );
        })}
        {!list.length && <li className="p-3 text-sm text-neutral-600">No members match.</li>}
      </ul>
    </div>
  );
}
