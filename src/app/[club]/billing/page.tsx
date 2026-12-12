import Link from "next/link";
import { requirePermission } from "@/lib/data";
import { allAccounts } from "@/lib/ledger";
import { formatMoney, financialYear } from "@/lib/billing";
import RunBilling from "@/components/billing/RunBilling";
import Icon from "@/components/ui/Icon";
import { LinkRow } from "@/components/ui/Rows";
import { MoreLink, SearchBox, shownCount } from "@/components/ui/Search";

export default async function BillingPage({
  params,
  searchParams,
}: {
  params: Promise<{ club: string }>;
  searchParams: Promise<{ q?: string; show?: string; n?: string }>;
}) {
  const slug = (await params).club;
  const { q = "", show = "all", n: nParam } = await searchParams;
  const n = shownCount(nParam);
  const { club, member, now } = await requirePermission(slug, "billing");
  const accounts = (await allAccounts(club, now.date)).filter((a) => a.active);
  const query = q.trim().toLowerCase();
  const list = accounts
    .filter((a) => !query || a.name.toLowerCase().includes(query) || a.phone.includes(query))
    .filter((a) => (show === "overdue" ? a.status.overdueDues > 0 || !!a.status.blocked : show === "due" ? a.status.balance > 0 : true));
  const totalDue = accounts.reduce((n, a) => n + Math.max(0, a.status.balance), 0);
  const overdue = accounts.filter((a) => a.status.blocked).length;
  const tab = (key: string, label: string) => (
    <Link href={`/${slug}/billing?show=${key}${q ? `&q=${encodeURIComponent(q)}` : ""}`} aria-current={show === key ? "page" : undefined}>
      {label}
    </Link>
  );
  const shown = list.slice(0, n);

  return (
    <div className="mx-auto max-w-3xl">
      <h1>Billing</h1>
      <p className="muted mt-1">
        {formatMoney(totalDue)} owed · {overdue} blocked
      </p>

      <div className="mt-5 space-y-3">
        <SearchBox q={q} placeholder="Name or mobile" keep={{ show }} />
        <div className="seg">
          {tab("all", "All")}
          {tab("due", "Owe money")}
          {tab("overdue", "Overdue")}
        </div>
      </div>

      <ul className="card mt-3 divide-y divide-line">
        {shown.map((a) => {
          const reminder = `Dear ${a.name}, a reminder from ${club.name}: ${formatMoney(a.status.balance)} is due on your club account. You can pay in the app or at the desk. Thank you.`;
          return (
            <li key={a.id} className="flex min-h-14 items-center justify-between gap-3 px-4 py-2 text-sm">
              <Link href={`/${slug}/billing/${a.id}`} className="min-w-0 flex-1 py-1">
                <div className="truncate font-medium">{a.name}</div>
                <div className="truncate text-muted">
                  {a.category}
                  {a.status.blocked ? " · blocked" : ""}
                </div>
              </Link>
              {a.status.balance > 0 && (
                <a
                  className="flex min-h-11 items-center text-green-700 underline"
                  target="_blank"
                  rel="noreferrer"
                  href={`https://wa.me/91${a.phone}?text=${encodeURIComponent(reminder)}`}
                >
                  WhatsApp reminder
                </a>
              )}
              <span className={`shrink-0 font-medium ${a.status.overdueDues > 0 ? "text-red-700" : ""}`}>
                {a.status.balance < 0 ? `${formatMoney(-a.status.balance)} credit` : formatMoney(a.status.balance)}
              </span>
            </li>
          );
        })}
        {!list.length && <li className="p-4 text-sm text-muted">No members match.</li>}
      </ul>
      <MoreLink
        shown={shown.length}
        total={list.length}
        href={`/${slug}/billing?show=${show}${q ? `&q=${encodeURIComponent(q)}` : ""}&n=${n + 20}`}
      />

      {member.role === "admin" && (
        <>
          <h2 className="section-title">Run billing</h2>
          <div className="card p-4">
            <RunBilling slug={slug} fy={financialYear(now.date)} />
          </div>
        </>
      )}
      <h2 className="section-title">More</h2>
      <div className="list">
        <LinkRow href={`/${slug}/billing/accounts`} icon="doc" title="Tally export and UPI Autopay" />
        {member.role === "admin" && (
          <a className="row" href={`/${slug}/billing/export?fy=${financialYear(now.date)}`}>
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand">
              <Icon name="doc" className="size-5" />
            </span>
            <span className="flex-1 font-medium">Download invoices for accountant</span>
          </a>
        )}
      </div>
    </div>
  );
}
