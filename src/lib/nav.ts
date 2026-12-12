// Pure helpers for the app's tab navigation (no server-only imports, unit tested).

export type NavTab = { href: string; match: string[] };

/** Which tab a path (after "/<club>") belongs to: the tab with the longest matching prefix ("" = the Book page). */
export function activeTab(tabs: NavTab[], rest: string): string | undefined {
  let best: { href: string; len: number } | undefined;
  for (const t of tabs)
    for (const m of t.match) {
      const hit = m === "" ? rest === "" : rest === m || rest.startsWith(m + "/");
      if (hit && (!best || m.length > best.len)) best = { href: t.href, len: m.length };
    }
  return best?.href;
}

/** How many rows of a long list to show: 20 by default, more when asked (?n=40), never absurdly many. */
export function shownCount(n?: string, page = 20) {
  const v = Number(n);
  return Number.isInteger(v) && v > 0 ? Math.min(v, 2000) : page;
}
