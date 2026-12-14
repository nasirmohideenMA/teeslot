// Reading a GHIN list the secretary pastes or uploads: the GHIN admin portal's club report (CSV), or any
// spreadsheet with a name or member number, a GHIN number and a handicap index. Pure, unit tested.

export type GhinRow = { line: number; name: string; memberNo: string; ghin: string; index: number | null; raw: string };
export type Member = { id: string; name: string; member_no: string | null; ghin_number: string | null };
export type Matched = GhinRow & { memberId: string | null; memberName: string | null; how: "ghin" | "member no" | "name" | null; problem: string | null };

/** Split one CSV or tab-separated line, keeping quoted commas. */
function cells(line: string, sep: string): string[] {
  if (sep === "\t") return line.split("\t").map((c) => c.trim());
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (q && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else q = !q;
    } else if (ch === "," && !q) {
      out.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

/** "14.2", "+1.4" (plus handicap), "NH" or blank -> number or null. Plus handicaps are stored negative. */
export function parseIndex(text: string): number | null {
  const t = text.trim().replace(/[a-z]$/i, ""); // GHIN marks like "12.4R" or "8.0L"
  if (!t || /^nh$/i.test(t)) return null;
  const plus = t.startsWith("+");
  const n = Number(plus ? t.slice(1) : t);
  if (!Number.isFinite(n) || n < 0 || n > 54) return null;
  return Math.round((plus ? -n : n) * 10) / 10;
}

/** Read the pasted text or file. The first line is a header if it names the columns; else columns are guessed. */
export function parseGhinList(text: string): GhinRow[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return [];
  const sep = lines[0].includes("\t") ? "\t" : lines[0].includes(",") ? "," : /\s{2,}/.test(lines[0]) ? "\t" : ",";
  const split = (l: string) => cells(sep === "\t" ? l.replace(/\s{2,}/g, "\t") : l, sep);
  const head = split(lines[0]).map((h) => h.toLowerCase());
  const find = (...words: RegExp[]) => head.findIndex((h) => words.some((w) => w.test(h)));
  const hasHeader = head.some((h) => /ghin|index|name|member|hcp|handicap/.test(h));
  let col = { name: -1, first: -1, last: -1, memberNo: -1, ghin: -1, index: -1 };
  if (hasHeader) {
    col = {
      ghin: find(/ghin/, /whs/, /golfer id/),
      index: find(/index/, /^hcp/, /handicap/),
      memberNo: find(/member\s*(no|number|#|id)/, /^mem/, /^no\.?$/),
      first: find(/first/),
      last: find(/last/, /surname/),
      name: find(/^name$/, /golfer name/, /player/, /full name/, /^name/),
    };
    if (col.name === col.first) col.name = -1;
  }
  const rows: GhinRow[] = [];
  lines.slice(hasHeader ? 1 : 0).forEach((l, i) => {
    const c = split(l);
    const { first, last, memberNo } = col;
    let { name, ghin, index } = col;
    if (!hasHeader) {
      // No header: the long all-digit cell is the GHIN number, the decimal-looking one the index, the rest the name.
      ghin = c.findIndex((x) => /^\d{6,10}$/.test(x));
      index = c.findIndex((x, j) => j !== ghin && /^\+?\d{1,2}(\.\d)?[a-z]?$/i.test(x));
      name = c.findIndex((x, j) => j !== ghin && j !== index && /[a-z]/i.test(x));
    }
    const at = (j: number) => (j >= 0 ? (c[j] ?? "").trim() : "");
    const fullName = at(name) || [at(first), at(last)].filter(Boolean).join(" ");
    // GHIN reports list names as "Last, First": turn them round.
    const nice = /^[^,]+,\s*[^,]+$/.test(fullName) ? fullName.split(/,\s*/).reverse().join(" ") : fullName;
    rows.push({
      line: i + (hasHeader ? 2 : 1),
      name: nice,
      memberNo: at(memberNo),
      ghin: at(ghin).replace(/\D/g, ""),
      index: parseIndex(at(index)),
      raw: l,
    });
  });
  return rows.filter((r) => r.name || r.ghin || r.memberNo);
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");
const normNo = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Match each row to a member: GHIN number first, then member number, then an exact, unique name. */
export function matchGhinRows(rows: GhinRow[], members: Member[]): Matched[] {
  const byGhin = new Map(members.filter((m) => m.ghin_number).map((m) => [m.ghin_number!, m]));
  const byNo = new Map(members.filter((m) => m.member_no).map((m) => [normNo(m.member_no!), m]));
  const byName = new Map<string, Member[]>();
  for (const m of members) byName.set(norm(m.name), [...(byName.get(norm(m.name)) ?? []), m]);
  const seen = new Set<string>();
  return rows.map((r) => {
    let m: Member | undefined;
    let how: Matched["how"] = null;
    const noKey = normNo(r.memberNo);
    if (r.ghin && byGhin.has(r.ghin)) {
      m = byGhin.get(r.ghin);
      how = "ghin";
    } else if (r.memberNo && byNo.has(noKey)) {
      m = byNo.get(noKey);
      how = "member no";
    } else if (r.name) {
      const list = byName.get(norm(r.name)) ?? [];
      if (list.length === 1) {
        m = list[0];
        how = "name";
      } else if (list.length > 1) return { ...r, memberId: null, memberName: null, how: null, problem: "Two members have this name: add the member number" };
    }
    let problem: string | null = null;
    if (!m) problem = "No member found";
    else if (r.index == null && !r.ghin) problem = "No index or GHIN number";
    else if (seen.has(m.id)) problem = "Listed twice";
    else if (m.ghin_number && r.ghin && m.ghin_number !== r.ghin && how !== "ghin") problem = `Member already has GHIN ${m.ghin_number}`;
    if (m && !problem) seen.add(m.id);
    return { ...r, memberId: m?.id ?? null, memberName: m?.name ?? null, how, problem };
  });
}
