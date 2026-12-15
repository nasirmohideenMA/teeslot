import Link from "@/components/ui/Link";
import { notFound } from "next/navigation";
import { requireMember } from "@/lib/data";
import { canConfirm, getRound, handicapOf, officialIndex, teeMap, type Round } from "@/lib/scores";
import { can } from "@/lib/permissions";
import { acceptRound, approveRound, confirmRound } from "@/lib/score-actions";
import CorrectRound from "@/components/scores/CorrectRound";
import { formatIndex, holeIndexes, isHistory, scoreHistory } from "@/lib/handicap";
import { roundTotals } from "@/lib/card-score";
import { toParText } from "@/lib/play";
import { formatDate } from "@/lib/time";
import ScoreMark from "@/components/play/ScoreMark";

/** One round's card: par, strokes and (when recorded) putts for each hole. */
export default async function RoundCard({ params }: { params: Promise<{ club: string; id: string }> }) {
  const { club: slug, id } = await params;
  const { club, member } = await requireMember(slug);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [r, tees] = await Promise.all([getRound(club.id, id), teeMap(club.id)]);
  if (!r) notFound();
  if (isHistory(r)) return <PastRound slug={slug} r={r} own={r.member_id === member.id} history={scoreHistory([r], tees).rounds[0]} />;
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

  const status =
    r.status === "confirmed"
      ? r.approved_by_name
        ? `Approved by ${r.approved_by_name}`
        : `Attested by ${r.marker_name ?? "a partner"}`
      : r.status === "pending"
        ? r.disputed_at
          ? `${mine ? "You" : r.member_name} said this card isn't right: the secretary will check it`
          : !r.attested_at
            ? mine
              ? "Is this your score? Accept it, then a partner attests it"
              : `Waiting for ${r.member_name} to accept this score`
            : r.marker_name
              ? "Waiting for a playing partner to attest"
              : "Waiting for the secretary to approve"
        : "Turned down: not right";
  const tone = r.status === "confirmed" ? "bg-brand-soft text-brand" : r.status === "pending" ? "bg-amber-50 text-amber-800" : "bg-red-50 text-red-700";
  const toPar = gross - parTotal;
  // Net and Stableford points from the handicap the player had going into this round (their current one if it isn't counted yet).
  const official = await officialIndex(club.id, r.member_id, club.rules.handicapSource);
  const net = tee ? roundTotals(r, tee, await handicapOf(club.id, r.member_id, tees), official) : null;
  const hcp = net?.hcp ?? null;

  return (
    <div className="mx-auto max-w-lg">
      <Link href={`/${slug}/${r.member_id === member.id ? "golf" : "scores"}`} className="inline-flex min-h-11 items-center text-sm font-medium text-muted">
        ← {r.member_id === member.id ? "My golf" : "Scores"}
      </Link>

      <div className="card mt-1 p-5 text-center">
        {r.member_id !== member.id && <p className="font-semibold">{r.member_name}</p>}
        <p className="text-sm text-muted">
          {formatDate(r.played_on, "long")} · {r.tee_name} tees · {r.holes === 18 ? "18 holes" : r.start_hole === 10 ? "Back 9" : "Front 9"}
        </p>
        <p className="eyebrow mt-3 text-muted">Gross</p>
        <h1 className="text-6xl font-bold tracking-tight tabular-nums">{gross}</h1>
        <p className={`mt-1 text-lg font-semibold ${toPar < 0 ? "text-brand" : "text-muted"}`}>{toParText(toPar)}</p>
        {r.holes === 18 && (
          <p className="mt-1 text-sm text-muted tabular-nums" data-testid="round-out-in">
            Out {r.scores.slice(0, 9).reduce((a, b) => a + b, 0)} · In {r.scores.slice(9).reduce((a, b) => a + b, 0)}
          </p>
        )}
        <div className="mt-4 grid grid-cols-3 divide-x divide-line border-t border-line pt-3" data-testid="round-net">
          <div className="stat py-1">
            <b>{net?.net ?? "–"}</b>
            {net?.net != null && net.nines && <small className="block text-xs text-muted tabular-nums">{net.nines[0].net} · {net.nines[1].net}</small>}
            <span>Net{hcp != null ? ` (${official != null ? "GHIN" : "club"} HC ${hcp})` : ""}</span>
          </div>
          <div className="stat py-1">
            <b className="text-brand">{net?.points ?? "–"}</b>
            {net?.points != null && net.nines && <small className="block text-xs text-muted tabular-nums">{net.nines[0].points} · {net.nines[1].points}</small>}
            <span>Stableford pts</span>
          </div>
          <div className="stat py-1">
            <b>{r.putts ? r.putts.reduce((a, b) => a + b, 0) : "–"}</b>
            <span>Putts</span>
          </div>
        </div>
        {hcp == null && <p className="mt-2 text-xs text-muted">Net and points show once there is a handicap index.</p>}
      </div>

      <p className={`mt-3 rounded-2xl px-4 py-2.5 text-center text-sm font-medium ${tone}`}>
        {status}
        {r.edited_by_name && <span className="block text-xs font-normal text-muted">Corrected by {r.edited_by_name}</span>}
      </p>
      {toAccept && (
        <div className="mt-3 flex gap-2" data-testid="accept">
          <form action={acceptRound.bind(null, slug, r.id, true)} className="flex-1">
            <button className="btn min-h-12 w-full">This is my score</button>
          </form>
          <form action={acceptRound.bind(null, slug, r.id, false)}>
            <button className="btn-quiet min-h-12">Not right</button>
          </form>
        </div>
      )}
      {(confirmable || (secretary && r.status === "pending")) && (
        <div className="mt-3 flex gap-2">
          <form action={(confirmable ? confirmRound : approveRound).bind(null, slug, r.id, true)} className="flex-1">
            <button className="btn min-h-12 w-full">{confirmable ? "Attest" : "Approve"}</button>
          </form>
          <form action={(confirmable ? confirmRound : approveRound).bind(null, slug, r.id, false)}>
            <button className="btn-quiet min-h-12">Not right</button>
          </form>
        </div>
      )}

      {nines.map((nine, n) => (
        <div key={n} className="card mt-4 overflow-x-auto p-2" data-testid="round-card">
          <table className="w-full table-fixed text-center text-sm">
            <tbody>
              <tr className="bg-canvas text-xs font-semibold text-muted">
                <th className="w-12 rounded-l-lg py-2 pl-2 text-left font-semibold">Hole</th>
                {nine.map((h) => (
                  <td key={h} className="py-2">{h + 1}</td>
                ))}
                <td className="w-10 rounded-r-lg py-2">{n === 0 && r.holes === 18 ? "Out" : r.holes === 18 ? "In" : "Tot"}</td>
              </tr>
              <Row label="Par" cells={nine.map((h) => tee?.par[h] ?? "")} total={nine.reduce((s, h) => s + (tee?.par[h] ?? 0), 0)} muted />
              <tr className="border-t border-line">
                <th className="py-1.5 pl-2 text-left text-xs font-semibold">Score</th>
                {nine.map((h) => (
                  <td key={h} className="py-1">
                    <ScoreMark strokes={r.scores[idx.indexOf(h)]} par={tee?.par[h] ?? 0} />
                  </td>
                ))}
                <td className="py-1.5 font-bold tabular-nums">{nine.reduce((t, h) => t + r.scores[idx.indexOf(h)], 0)}</td>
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
      <th className="py-1.5 pl-2 text-left font-normal">{label}</th>
      {cells.map((c, i) => (
        <td key={i} className="py-1.5 tabular-nums">{c}</td>
      ))}
      <td className="py-1.5 font-medium tabular-nums">{total}</td>
    </tr>
  );
}

/** A past round brought in from the club's previous app: totals only, no hole-by-hole card. */
function PastRound({ slug, r, own, history }: { slug: string; r: Round; own: boolean; history?: { toPar: number } }) {
  const nine = r.holes === 9;
  return (
    <div className="mx-auto max-w-lg">
      <Link href={`/${slug}/${own ? "golf" : "scores"}`} className="inline-flex min-h-11 items-center text-sm font-medium text-muted">
        ← {own ? "My golf" : "Scores"}
      </Link>
      <div className="card mt-1 p-5 text-center" data-testid="past-round">
        {!own && <p className="font-semibold">{r.member_name}</p>}
        <p className="text-sm text-muted">
          {formatDate(r.played_on, "long")} · {r.course_name ?? "Pilikula"} · {r.tee_label ?? `${r.tee_name} tees`}
          {nine ? " · 9 holes" : ""}
        </p>
        <p className="eyebrow mt-3 text-muted">Gross</p>
        <h1 className="text-6xl font-bold tracking-tight tabular-nums">{r.gross_total}</h1>
        {history && Number.isFinite(history.toPar) && <p className="mt-1 text-lg font-semibold text-muted">{toParText(history.toPar)}</p>}
        <div className="mt-4 grid grid-cols-3 divide-x divide-line border-t border-line pt-3">
          <div className="stat py-1">
            <b>{r.adjusted_total ?? "–"}</b>
            <span>{nine ? "Adjusted (18)" : "Adjusted"}</span>
          </div>
          <div className="stat py-1">
            <b>{r.given_diff == null ? "–" : Number(r.given_diff).toFixed(1)}</b>
            <span>Differential</span>
          </div>
          <div className="stat py-1">
            <b>{formatIndex(r.given_index == null ? null : Number(r.given_index))}</b>
            <span>Index after</span>
          </div>
        </div>
      </div>
      <p className="mt-3 rounded-2xl bg-brand-soft px-4 py-2.5 text-center text-sm font-medium text-brand">
        From the previous scoring app
      </p>
    </div>
  );
}
