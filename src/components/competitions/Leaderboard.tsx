import { hcpText, leaderboard, toParText, VIEW_LABEL, type Competitor, type View } from "@/lib/tournament";

export function scoreText(c: Competitor, view: View) {
  const r = c.result;
  if (!r.thru) return "–";
  if (view === "points") return String(r.points);
  if (view === "grossPoints") return String(r.grossPoints);
  return toParText(view === "net" ? r.netToPar : r.grossToPar);
}

export function thruText(c: Competitor) {
  return c.result.thru === 18 ? "F" : c.result.thru ? String(c.result.thru) : "–";
}

/** One ranked table. big = the TV version. */
export default function Leaderboard({
  field,
  view,
  division = null,
  big,
  highlight,
  limit,
}: {
  field: Competitor[];
  view: View;
  division?: string | null;
  big?: boolean;
  highlight?: string[];
  limit?: number;
}) {
  const rows = leaderboard(field, view, division).slice(0, limit ?? Infinity);
  const total = (c: Competitor) =>
    c.result.thru === 18 && (view === "net" || view === "gross") ? (view === "net" ? c.result.net : c.result.gross) : null;
  if (!rows.length) return <p className={big ? "text-2xl text-white/70" : "p-3 text-sm text-neutral-500"}>No players yet.</p>;
  return (
    <table className={`w-full ${big ? "text-2xl" : "text-sm"}`}>
      <thead>
        <tr className={big ? "text-left text-white/60" : "text-left text-neutral-500"}>
          <th className="w-12 px-2 py-1 font-medium">Pos</th>
          <th className="px-2 py-1 font-medium">{field[0]?.entryIds.length > 1 ? "Team" : "Player"}</th>
          <th className="w-14 px-2 py-1 text-right font-medium">Thru</th>
          <th className="w-20 px-2 py-1 text-right font-medium">{VIEW_LABEL[view]}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(({ item: c, pos, tied }) => (
          <tr
            key={c.id}
            className={`${big ? "border-t border-white/10" : "border-t border-neutral-100"} ${highlight?.some((h) => c.entryIds.includes(h)) ? (big ? "bg-white/10" : "bg-green-50") : ""}`}
          >
            <td className="px-2 py-1.5 tabular-nums">{c.result.thru ? `${tied ? "T" : ""}${pos}` : ""}</td>
            <td className="px-2 py-1.5">
              <span className="font-medium">{c.name}</span>
              <span className={big ? "ml-2 text-lg text-white/50" : "ml-1 text-xs text-neutral-500"}>({hcpText(c.hcp)})</span>
            </td>
            <td className={`px-2 py-1.5 text-right tabular-nums ${big ? "text-white/70" : "text-neutral-500"}`}>{thruText(c)}</td>
            <td className="px-2 py-1.5 text-right font-semibold tabular-nums">
              {scoreText(c, view)}
              {total(c) != null && <span className={big ? "ml-2 text-lg font-normal text-white/50" : "ml-1 text-xs font-normal text-neutral-500"}>{total(c)}</span>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
