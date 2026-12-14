import Link from "next/link";
import Icon, { type IconName } from "@/components/ui/Icon";

export type Tile = { href: string; title: string; icon: IconName; badge?: number | null };

/** A titled group of square shortcuts: icon over a short label. Three across on a phone, four on a desk. */
export function TileGroup({ title, tiles }: { title: string; tiles: Tile[] }) {
  return (
    <section>
      <h2 className="section-title">{title}</h2>
      <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4">
        {tiles.map((t) => (
          <Link
            key={t.href}
            href={t.href}
            className="card relative flex min-h-[6.5rem] flex-col items-center justify-center gap-2.5 px-2 py-4 text-center transition hover:border-brand/30 hover:shadow-sm active:scale-[0.98]"
          >
            <span className="flex size-10 items-center justify-center rounded-full bg-brand-soft text-brand">
              <Icon name={t.icon} className="size-5" />
            </span>
            <span className="line-clamp-2 text-[0.8125rem] leading-tight font-medium text-ink">{t.title}</span>
            {t.badge ? <span className="pill absolute top-2 right-2">{t.badge}</span> : null}
          </Link>
        ))}
      </div>
    </section>
  );
}

/** Key numbers in one calm card: label, a big figure, a short note. Tappable when there is a page behind it. */
export function StatStrip({ stats }: { stats: { label: string; value: string; sub: string; href?: string }[] }) {
  return (
    <div className="card grid grid-cols-2 overflow-hidden sm:grid-cols-4">
      {stats.map((s, i) => {
        const edge = `${i % 2 ? "border-l" : ""} ${i >= 2 ? "border-t sm:border-t-0" : ""} ${i === 2 ? "sm:border-l" : ""} border-line`;
        const body = (
          <>
            <div className="text-[0.6875rem] font-semibold tracking-wide text-muted uppercase">{s.label}</div>
            <div className="mt-1 truncate text-[1.625rem] leading-tight font-semibold tracking-tight tabular-nums">{s.value}</div>
            <div className="truncate text-xs text-muted">{s.sub}</div>
          </>
        );
        return s.href ? (
          <Link key={s.label} href={s.href} className={`block p-4 transition-colors hover:bg-neutral-50 ${edge}`}>
            {body}
          </Link>
        ) : (
          <div key={s.label} className={`p-4 ${edge}`}>
            {body}
          </div>
        );
      })}
    </div>
  );
}
