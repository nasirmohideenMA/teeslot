import Link from "next/link";
import { notFound } from "next/navigation";
import { requireMember } from "@/lib/data";
import { canConfirm, getRound, teeMap } from "@/lib/scores";
import { can } from "@/lib/permissions";
import { acceptRound, approveRound, confirmRound } from "@/lib/score-actions";
import CorrectRound from "@/components/scores/CorrectRound";
import { holeIndexes } from "@/lib/handicap";
import { toParText } from "@/lib/play";
import { formatDate } from "@/lib/time";

/** One round's card: par, strokes and (when recorded) putts for each hole. */
export default async function RoundCard({ params }: { params: Promise<{ club: string; id: string }> }) {
  const { club: slug, id } = await params;
  const { club, member } = await requireMember(slug);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [r, tees] = await Promise.all([getRound(club.id, id), teeMap(club.id)]);
  if (!r) notFound();
  // Every member can see every score (club rule); confirming and correcting are limited.
  const confirmable = await canConfirm(r, member.id);
  const secretary = can(member, "scores") && r.member_id !== member.id;
  const mine = r.member_id === member.id;
  const toAccept = mine && r.status === "pending" && !r.attested_at && !r.disputed_at;
  const tee = tees.get(r.tee_set_id);
  const idx = holeIndexes(r);
  const par = idx.map((h) => tee?.par[h] ?? 0);
  const gross = r.scores.reduce((a, b) => a + b, 0);
  const parTotal = par.reduce((a, b) => a + b, 0);
  const nines = r.holes === 18 ? [idx.slice(0, 9), idx.slice(9)] : [idx];

  return (
    <div className="mx-auto max-w-lg">
      <Link href={`/${slug}/${r.member_id === member.id ? "golf" : "scores"}`} className="inline-flex min-h-11 items-center text-sm text-muted">← {r.member_id === member.id ? "My golf" : "Scores"}</Link>
      <h1 className="mt-1">
        {gross} <span className="text-lg font-normal text-neutral-500">({toParText(gross - parTotal)})</span>
      </h1>
      <p className="muted">
        {formatDate(r.played_on, "long")} · {r.tee_name} tees · {r.holes === 18 ? "18 holes" : r.start_hole === 10 ? "Back 9" : "Front 9"}
        {r.putts && ` · ${r.putts.reduce((a, b) => a + b, 0)} putts`}
      </p>
      {r.member_id !== member.id && <p className="text-sm font-medium">{r.member_name}</p>}
      <p className={`mt-1 text-sm ${r.status === "confirmed" ? "text-green-700" : "text-amber-700"}`}>
        {r.status === "confirmed"
          ? r.approved_by_name
            ? `Approved by ${r.approved_by_name}`
            : `Confirmed by ${r.marker_name ?? "a partner"}`
          : r.status === "pending"
            ? r.disputed_at
              ? `${mine ? "You" : r.member_name} said this card isn't right: the secretary will check it`
              : !r.attested_at
                ? mine
                  ? "Is this your score? Accept it, then a partner confirms it"
                  : `Waiting for ${r.member_name} to accept this score`
                : r.marker_name
              ? "Waiting for a playing partner to confirm"
              : "Waiting for the secretary to approve"
            : "Turned down: not right"}
        {r.edited_by_name && <span className="block text-xs text-muted">Corrected by {r.edited_by_name}</span>}
      </p>
      {toAccept && (
        <div className="mt-3 flex gap-2" data-testid="accept">
          <form action={acceptRound.bind(null, slug, r.id, true)} className="flex-1">
            <button className="btn w-full">This is my score</button>
          </form>
          <form action={acceptRound.bind(null, slug, r.id, false)}>
            <button className="btn-quiet">Not right</button>
          </form>
        </div>
      )}
      {(confirmable || (secretary && r.status === "pending")) && (
        <div className="mt-3 flex gap-2">
          <form action={(confirmable ? confirmRound : approveRound).bind(null, slug, r.id, true)} className="flex-1">
            <button className="btn w-full">{confirmable ? "Confirm" : "Approve"}</button>
          </form>
          <form action={(confirmable ? confirmRound : approveRound).bind(null, slug, r.id, false)}>
            <button className="btn-quiet">Not right</button>
          </form>
        </div>
      )}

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
      {secretary && (r.status === "confirmed" || (r.status === "pending" && r.disputed_at)) && (
        <CorrectRound slug={slug} id={r.id} holes={idx.map((h) => h + 1)} scores={r.scores} putts={r.putts} />
      )}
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
