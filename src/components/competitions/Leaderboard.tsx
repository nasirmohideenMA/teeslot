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
  compact,
}: {
  field: Competitor[];
  view: View;
  division?: string | null;
  big?: boolean;
  highlight?: string[];
  limit?: number;
  /** TV only: tighter rows so 15 fit on one screen. */
  compact?: boolean;
}) {
  const rows = leaderboard(field, view, division).slice(0, limit ?? Infinity);
  const total = (c: Competitor) =>
    c.result.thru === 18 && (view === "net" || view === "gross") ? (view === "net" ? c.result.net : c.result.gross) : null;
  if (big) return <BigBoard compact={compact} rows={rows} view={view} team={field[0]?.entryIds.length > 1} total={total} />;
  if (!rows.length) return <p className="p-4 text-sm text-muted">No players yet.</p>;
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-left text-[11px] font-semibold tracking-wide text-muted uppercase">
          <th className="w-14 py-2 pr-2 pl-4 font-semibold">Pos</th>
          <th className="px-2 py-2 font-semibold">{field[0]?.entryIds.length > 1 ? "Team" : "Player"}</th>
          <th className="w-14 px-2 py-2 text-right font-semibold">Thru</th>
          <th className="w-20 py-2 pr-4 pl-2 text-right font-semibold">{VIEW_LABEL[view]}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(({ item: c, pos, tied }) => {
          const lead = pos === 1 && c.result.thru > 0;
          return (
            <tr
              key={c.id}
              className={`border-t border-line ${highlight?.some((h) => c.entryIds.includes(h)) ? "bg-brand-soft" : ""}`}
            >
              <td className="py-2.5 pr-2 pl-4 tabular-nums">
                {c.result.thru ? (
                  <span
                    className={`inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs font-semibold ${
                      lead ? "bg-brand text-white" : "text-muted"
                    }`}
                  >
                    {tied ? "T" : ""}
                    {pos}
                  </span>
                ) : null}
              </td>
              <td className="px-2 py-2.5">
                <span className="font-medium">{c.name}</span>
                <span className="ml-1.5 text-xs text-muted">{hcpText(c.hcp)}</span>
              </td>
              <td className="px-2 py-2.5 text-right text-muted tabular-nums">{thruText(c)}</td>
              <td className={`py-2.5 pr-4 pl-2 text-right font-semibold whitespace-nowrap tabular-nums ${lead ? "text-brand" : ""}`}>
                {scoreText(c, view)}
                {total(c) != null && <span className="ml-1 text-xs font-normal text-muted">{total(c)}</span>}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** The clubhouse TV version: big type sized to the screen height, leader picked out in the club colour. */
function BigBoard({
  rows,
  view,
  team,
  total,
  compact,
}: {
  compact?: boolean;
  rows: ReturnType<typeof leaderboard>;
  view: View;
  team: boolean;
  total: (c: Competitor) => number | null;
}) {
  if (!rows.length) return <p className="py-[2vh] text-[3vh] text-muted">No players yet.</p>;
  const cell = compact ? "py-[0.35vh]" : "py-[1.1vh]";
  return (
    <table className={`w-full table-fixed leading-tight ${compact ? "text-[2.5vh]" : "text-[3vh]"}`}>
      <thead>
        <tr className="text-left text-[1.9vh] font-semibold tracking-wide text-muted uppercase">
          <th className="w-[9.5vh] pb-[1vh] font-semibold">Pos</th>
          <th className="pb-[1vh] font-semibold">{team ? "Team" : "Player"}</th>
          <th className="w-[9vh] pb-[1vh] text-right font-semibold">Thru</th>
          <th className="w-[17vh] pb-[1vh] text-right font-semibold whitespace-nowrap">{VIEW_LABEL[view]}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(({ item: c, pos, tied }) => {
          const lead = pos === 1 && c.result.thru > 0;
          return (
            <tr key={c.id} className={lead ? "bg-brand-soft" : "border-t border-line"}>
              <td className={`${cell} pl-[1vh] tabular-nums`}>
                {c.result.thru ? (
                  <span
                    className={`inline-flex ${compact ? "h-[3.4vh] min-w-[3.4vh]" : "h-[4vh] min-w-[4vh]"} items-center justify-center rounded-full px-[0.8vh] text-[2.4vh] font-semibold ${
                      lead ? "bg-brand text-white" : "text-muted"
                    }`}
                  >
                    {tied ? "T" : ""}
                    {pos}
                  </span>
                ) : null}
              </td>
              <td className={`${cell} truncate pr-[1vh]`}>
                <span className="font-semibold">{c.name}</span>
                <span className="ml-[1vh] text-[2.2vh] text-muted">{hcpText(c.hcp)}</span>
              </td>
              <td className={`${cell} text-right text-[2.6vh] text-muted tabular-nums`}>{thruText(c)}</td>
              <td className={`${cell} pr-[1.4vh] text-right font-bold tabular-nums ${lead ? "text-brand" : ""}`}>
                {scoreText(c, view)}
                {total(c) != null && <span className="ml-[1vh] text-[2.2vh] font-normal text-muted">{total(c)}</span>}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
