import Link from "@/components/ui/Link";
import Icon from "./Icon";

/** Search box for long lists (plain GET form, works without JavaScript). */
export function SearchBox({
  q,
  placeholder = "Search by name",
  keep = {},
  autoFocus,
}: {
  q: string;
  placeholder?: string;
  keep?: Record<string, string | undefined>;
  autoFocus?: boolean;
}) {
  return (
    <form role="search" className="relative">
      {Object.entries(keep).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
      <Icon name="search" className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-neutral-400" />
      <input
        name="q"
        type="search"
        defaultValue={q}
        placeholder={placeholder}
        aria-label={placeholder}
        className="input pl-10"
        autoFocus={autoFocus}
      />
    </form>
  );
}

export { shownCount } from "@/lib/nav";

/** "Showing 20 of 750 · Show more" under a cut list. */
export function MoreLink({ shown, total, href }: { shown: number; total: number; href: string }) {
  if (total <= shown) return null;
  return (
    <div className="mt-3 flex items-center justify-between gap-3 px-1 text-sm text-muted">
      <span>
        {shown} of {total}. Search to find others.
      </span>
      <Link href={href} className="btn-quiet">
        Show more
      </Link>
    </div>
  );
}
