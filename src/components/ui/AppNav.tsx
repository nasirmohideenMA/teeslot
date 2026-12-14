"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import Icon, { type IconName } from "./Icon";
import { activeTab } from "@/lib/nav";

export type Tab = { href: string; label: string; icon: IconName; match: string[]; primary?: boolean };

function useRest(slug: string) {
  const path = usePathname() ?? "";
  const rest = path.slice(slug.length + 1);
  return rest === "/" ? "" : rest;
}

/** Phone: fixed bottom tab bar. Desktop: the same tabs in the slim top bar. */
export function AppNav({ slug, tabs, place }: { slug: string; tabs: Tab[]; place: "top" | "bottom" }) {
  const rest = useRest(slug);
  const on = activeTab(tabs, rest);
  if (place === "top")
    return (
      <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
        {tabs.map((t) => (
          <Link
            key={t.href}
            href={`/${slug}${t.href}`}
            aria-current={on === t.href ? "page" : undefined}
            className={`flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-medium ${on === t.href ? "bg-white/20 text-white" : "text-white/80 hover:bg-white/10 hover:text-white"}`}
          >
            <Icon name={t.icon} className="size-5" />
            {t.label}
          </Link>
        ))}
      </nav>
    );
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden print:hidden"
    >
      <ul className="mx-auto flex h-[var(--nav-h)] max-w-lg">
        {tabs.map((t) => {
          const active = on === t.href;
          if (t.primary)
            return (
              <li key={t.href} className="flex flex-1 justify-center">
                <Link
                  href={`/${slug}${t.href}`}
                  aria-current={active ? "page" : undefined}
                  className="-mt-5 flex flex-col items-center gap-0.5 text-[11px] font-semibold text-brand"
                  data-testid="play-tab"
                >
                  <span className="flex size-14 items-center justify-center rounded-full bg-brand text-white shadow-lg ring-4 ring-white">
                    <Icon name={t.icon} className="size-7" />
                  </span>
                  {t.label}
                </Link>
              </li>
            );
          return (
            <li key={t.href} className="flex-1">
              <Link
                href={`/${slug}${t.href}`}
                aria-current={active ? "page" : undefined}
                className={`flex h-full flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${active ? "text-brand" : "text-neutral-500"}`}
              >
                <Icon name={t.icon} className="size-6" />
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Sub-tabs for a tab with several pages (e.g. My golf: bookings, scores, competitions, course). */
export function SubTabs({ slug, items }: { slug: string; items: { href: string; label: string }[] }) {
  const rest = useRest(slug);
  if (!items.some((i) => i.href === rest)) return null;
  return (
    <div className="mx-auto mb-5 max-w-lg print:hidden">
      <nav aria-label="Sections" className="seg">
        {items.map((i) => (
          <Link key={i.href} href={`/${slug}${i.href}`} aria-current={i.href === rest ? "page" : undefined}>
            {i.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
