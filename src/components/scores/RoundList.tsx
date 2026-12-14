import Link from "next/link";
import { formatDate } from "@/lib/time";
import { formatIndex, type ScoredRound } from "@/lib/handicap";

const toPar = (n: number) => (n === 0 ? "E" : n > 0 ? `+${n}` : String(n));

/** Confirmed rounds with gross, to par, differential and the index after each. */
export default function RoundList({ rounds, tees, slug }: { rounds: ScoredRound[]; tees: Map<string, { name: string }>; slug?: string }) {
  if (!rounds.length) return <p className="mt-2 text-sm text-neutral-500">No confirmed rounds yet.</p>;
  return (
    <div className="card mt-2 overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-neutral-500">
          <tr>
            <th className="p-2">Date</th>
            <th className="p-2">Round</th>
            <th className="p-2 text-right">Score</th>
            <th className="p-2 text-right">Diff.</th>
            <th className="p-2 text-right">Index</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-100">
          {[...rounds].reverse().map((r) => (
            <tr key={r.id}>
              <td className="p-2 whitespace-nowrap">{slug ? <Link href={`/${slug}/scores/${r.id}`} className="text-brand underline">{formatDate(r.played_on)}</Link> : formatDate(r.played_on)}</td>
              <td className="p-2 text-neutral-600">
                {r.holes === 18 ? "18" : r.start_hole === 10 ? "Back 9" : "Front 9"} · {tees.get(r.tee_set_id)?.name}
              </td>
              <td className="p-2 text-right">
                {r.gross} <span className="text-neutral-500">({toPar(r.toPar)})</span>
              </td>
              <td className="p-2 text-right">{r.differential == null ? (r.holes === 9 ? "with next 9" : "–") : r.differential.toFixed(1)}</td>
              <td className="p-2 text-right">{formatIndex(r.indexAfter)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Scorecard({ scores, start, holes, par }: { scores: number[]; start: number; holes: number; par: number[] }) {
  const first = holes === 9 && start === 10 ? 9 : 0;
  return (
    <div className="mt-2 flex flex-wrap gap-1 text-center text-xs">
      {scores.map((s, i) => {
        const p = par[first + i];
        const tone = s < p ? "bg-green-100 text-green-800" : s > p + 1 ? "bg-red-50 text-red-700" : s > p ? "bg-neutral-100" : "bg-white";
        return (
          <span key={i} className={`w-8 rounded border border-neutral-200 py-0.5 ${tone}`}>
            <span className="block text-[10px] text-neutral-400">{first + i + 1}</span>
            {s}
          </span>
        );
      })}
    </div>
  );
}
