import Link from "@/components/ui/Link";
import Icon, { type IconName } from "./Icon";

/** One tappable row in a list: icon, a short title, an optional key fact on the right. */
export function LinkRow({
  href,
  icon,
  title,
  fact,
  badge,
  external,
}: {
  href: string;
  icon?: IconName;
  title: React.ReactNode;
  fact?: React.ReactNode;
  badge?: number | string | null;
  external?: boolean;
}) {
  const body = (
    <>
      {icon && (
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand">
          <Icon name={icon} className="size-5" />
        </span>
      )}
      <span className="min-w-0 flex-1 truncate font-medium">{title}</span>
      {badge ? <span className="pill">{badge}</span> : null}
      {fact != null && <span className="shrink-0 text-sm text-muted">{fact}</span>}
      <Icon name="chevron" className="chev size-4" />
    </>
  );
  return external ? (
    <a href={href} className="row" target="_blank" rel="noreferrer">
      {body}
    </a>
  ) : (
    <Link href={href} className="row">
      {body}
    </Link>
  );
}

/** A small titled group of rows. */
export function RowGroup({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <section>
      {title && <h2 className="section-title">{title}</h2>}
      <div className="list">{children}</div>
    </section>
  );
}

/** Page title with an optional back link and one action on the right. */
export function PageHead({
  title,
  back,
  action,
  sub,
}: {
  title: React.ReactNode;
  back?: { href: string; label: string };
  action?: React.ReactNode;
  sub?: React.ReactNode;
}) {
  return (
    <div className="mb-5">
      {back && (
        <Link href={back.href} className="-ml-1 mb-1 inline-flex min-h-11 items-center gap-1 text-sm text-muted hover:text-ink">
          <Icon name="back" className="size-4" />
          {back.label}
        </Link>
      )}
      <div className="flex items-center justify-between gap-3">
        <h1 className="min-w-0">{title}</h1>
        {action}
      </div>
      {sub && <p className="muted mt-1">{sub}</p>}
    </div>
  );
}
