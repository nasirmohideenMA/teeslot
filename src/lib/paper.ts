import type { PaperSection } from "./tournaments";

/** Category tables first; the full field only when the sheet has no category tables. Top `n` of each. */
export function topOfSections(sections: PaperSection[], n = 5): PaperSection[] {
  const cats = sections.filter((s) => !/^all players$/i.test(s.title.trim()));
  return (cats.length ? cats : sections).map((s) => ({ ...s, rows: s.rows.filter((r) => r.place !== "WD").slice(0, n) }));
}
