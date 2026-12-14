import Link from "next/link";
import { notFound } from "next/navigation";
import { requireMember } from "@/lib/data";
import { getRound, teeMap } from "@/lib/scores";
import { holeIndexes } from "@/lib/handicap";
import { toParText } from "@/lib/play";
import { formatDate } from "@/lib/time";

/** One round's card: par, strokes and (when recorded) putts for each hole. */
export default async function RoundCard({ params }: { params: Promise<{ club: string; id: string }> }) {
  const { club: slug, id } = await params;
  const { club, member } = await requireMember(slug);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [r, tees] = await Promise.all([getRound(club.id, id), teeMap(club.id)]);
  if (!r || (r.member_id !== member.id && r.marker_id !== member.id)) notFound();
  const tee = tees.get(r.tee_set_id);
  const idx = holeIndexes(r);
  const par = idx.map((h) => tee?.par[h] ?? 0);
  const gross = r.scores.reduce((a, b) => a + b, 0);
  const parTotal = par.reduce((a, b) => a + b, 0);
  const nines = r.holes === 18 ? [idx.slice(0, 9), idx.slice(9)] : [idx];

  return (
    <div className="mx-auto max-w-lg">
      <Link href={`/${slug}/golf`} className="inline-flex min-h-11 items-center text-sm text-muted">← My golf</Link>
      <h1 className="mt-1">
        {gross} <span className="text-lg font-normal text-neutral-500">({toParText(gross - parTotal)})</span>
      </h1>
      <p className="muted">
        {formatDate(r.played_on, "long")} · {r.tee_name} tees · {r.holes === 18 ? "18 holes" : r.start_hole === 10 ? "Back 9" : "Front 9"}
        {r.putts && ` · ${r.putts.reduce((a, b) => a + b, 0)} putts`}
      </p>
      <p className={`mt-1 text-sm ${r.status === "confirmed" ? "text-green-700" : "text-amber-700"}`}>
        {r.status === "confirmed" ? `Confirmed by ${r.marker_name}` : r.status === "pending" ? `Waiting for ${r.marker_name} to confirm` : `${r.marker_name} said it isn't right`}
      </p>

      {nines.map((nine, n) => (
        <div key={n} className="card mt-4 overflow-x-auto" data-testid="round-card">
          <table className="w-full table-fixed text-center text-[13px]">
            <tbody>
              <Row label="Hole" cells={nine.map((h) => h + 1)} total={n === 0 && r.holes === 18 ? "Out" : r.holes === 18 ? "In" : "Tot"} muted />
              <Row label="Par" cells={nine.map((h) => tee?.par[h] ?? "")} total={nine.reduce((s, h) => s + (tee?.par[h] ?? 0), 0)} muted />
              <tr className="border-t border-line font-semibold">
                <th className="w-11 py-1.5 pl-2 text-left text-xs font-normal text-muted">Score</th>
                {nine.map((h) => {
                  const s = r.scores[idx.indexOf(h)];
                  const p = tee?.par[h] ?? s;
                  return (
                    <td key={h} className="py-1">
                      <span className={`inline-block w-6 py-0.5 ${s < p ? "rounded-full bg-green-100 text-green-800" : s > p ? "rounded bg-neutral-100" : ""}`}>{s}</span>
                    </td>
                  );
                })}
                <td className="w-9 py-1.5 pr-1">{nine.reduce((t, h) => t + r.scores[idx.indexOf(h)], 0)}</td>
              </tr>
              {r.putts && (
                <Row label="Putts" cells={nine.map((h) => r.putts![idx.indexOf(h)])} total={nine.reduce((t, h) => t + r.putts![idx.indexOf(h)], 0)} muted />
              )}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}

function Row({ label, cells, total, muted }: { label: string; cells: (number | string)[]; total: number | string; muted?: boolean }) {
  return (
    <tr className={muted ? "text-xs text-muted" : ""}>
      <th className="w-11 py-1.5 pl-2 text-left font-normal">{label}</th>
      {cells.map((c, i) => (
        <td key={i} className="py-1">{c}</td>
      ))}
      <td className="w-9 py-1.5 pr-1 font-medium">{total}</td>
    </tr>
  );
}
