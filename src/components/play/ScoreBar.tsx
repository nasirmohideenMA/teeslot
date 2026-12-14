"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { agreeHole, fetchCard, finishGroup, leaveGroup, saveHoleScores } from "@/lib/play-actions";
import { confirmGroupRounds } from "@/lib/score-actions";
import type { LiveCard, LivePlayer } from "@/lib/play-data";
import { groupReady, toParText, type HoleScore } from "@/lib/play";

const POLL_MS = 5000;
type Row = { playerId: string; strokes: number | null; putts: number | null; assumed?: boolean };
type Pending = { groupId: string; hole: number; rows: Row[] };

const firstName = (n: string) => n.split(" ")[0];
const shortName = (p: LivePlayer) => (p.guest ? p.name : firstName(p.name));
const pendingKey = (memberId: string) => `teeslot:pending:${memberId}`;

function readPending(memberId: string): Pending[] {
  try {
    const v = JSON.parse(localStorage.getItem(pendingKey(memberId)) ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
function writePending(memberId: string, list: Pending[]) {
  try {
    if (list.length) localStorage.setItem(pendingKey(memberId), JSON.stringify(list));
    else localStorage.removeItem(pendingKey(memberId));
  } catch {}
}

/** Running totals for a player: strokes and to-par over the holes agreed so far. */
function totals(p: LivePlayer, par: number[]) {
  let strokes = 0;
  let parSoFar = 0;
  let thru = 0;
  for (const [h, s] of Object.entries(p.holes))
    if (s.state === "ok") {
      strokes += s.strokes;
      parSoFar += par[Number(h) - 1] ?? 0;
      thru++;
    }
  return { strokes, toPar: strokes - parSoFar, thru };
}

/**
 * The group's shared card on the hole screen: an "Add score" bar at the bottom, and a sheet with
 * plus/minus for every player in the group. Anyone in the group can score; every phone sees it within seconds.
 */
export default function ScoreBar({
  slug,
  memberId,
  hole,
  par,
  si,
  initial,
}: {
  slug: string;
  memberId: string;
  hole: number;
  par: number[];
  si: number[];
  initial: LiveCard | null;
}) {
  const router = useRouter();
  const [card, setCard] = useState<LiveCard | null>(initial);
  const [open, setOpen] = useState<"hole" | "card" | "finish" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const id = card?.id;

  // Send anything saved while there was no signal, then fetch the latest card.
  const sync = useCallback(async () => {
    if (!id) return;
    try {
      let latest: LiveCard | null | undefined;
      const queue = readPending(memberId);
      for (const p of queue) {
        const r = await saveHoleScores(slug, p.groupId, p.hole, p.rows);
        if (r.card) latest = r.card;
      }
      writePending(memberId, []);
      latest = (await fetchCard(slug, id)) ?? latest;
      if (latest) setCard((c) => (c && c.version === latest!.version ? c : latest!));
      setOffline(false);
    } catch {
      setOffline(true);
    }
  }, [id, memberId, slug]);

  useEffect(() => {
    if (!id || card?.status !== "playing") return;
    sync();
    const t = setInterval(() => document.visibilityState === "visible" && sync(), POLL_MS);
    return () => clearInterval(t);
  }, [id, card?.status, sync]);

  if (!card || card.status === "abandoned")
    return (
      <Bar>
        <span className="text-sm text-neutral-600">Keep score for your group as you play</span>
        <Link href={`/${slug}/play`} className="btn py-2" data-testid="start-round">Play a round</Link>
      </Bar>
    );

  const me = card.players.find((p) => p.memberId === memberId);
  const check = groupReady(card.order, card.players);
  const flaggedHere = card.players.filter((p) => p.holes[hole]?.state === "flagged").length;
  const allIn = card.players.every((p) => p.holes[hole]?.state === "ok");
  const inRound = card.order.includes(hole);
  const nextHole = card.order[card.order.indexOf(hole) + 1];

  async function save(rows: Row[]) {
    setBusy(true);
    setError(null);
    try {
      const r = await saveHoleScores(slug, card!.id, hole, rows);
      if (r.error) setError(r.error);
      if (r.card) setCard(r.card);
    } catch {
      // No signal: keep it on the phone and send it with the next check.
      writePending(memberId, [...readPending(memberId), { groupId: card!.id, hole, rows }]);
      setOffline(true);
      setCard({
        ...card!,
        players: card!.players.map((p) => {
          const row = rows.find((x) => x.playerId === p.id);
          return row?.strokes ? { ...p, holes: { ...p.holes, [hole]: { state: "ok", strokes: row.strokes, putts: row.putts } } } : p;
        }),
      });
    }
    setBusy(false);
  }

  if (card.status === "finished") return <Finished slug={slug} card={card} memberId={memberId} par={par} />;

  return (
    <>
      <Bar>
        <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setOpen("card")} data-testid="running">
          <span className="block truncate text-sm font-semibold">
            {card.players
              .map((p) => {
                const t = totals(p, par);
                return `${p.memberId === memberId ? "You" : shortName(p)} ${t.thru ? toParText(t.toPar) : "–"}`;
              })
              .join(" · ")}
          </span>
          <span className={`block text-xs ${check.flagged ? "text-amber-700" : "text-muted"}`}>
            {check.flagged ? `${check.flagged} ${check.flagged === 1 ? "score" : "scores"} to agree · ` : ""}
            {offline ? "No signal, scores kept on this phone · " : ""}
            Hole {hole} · par {par[hole - 1]}
          </span>
        </button>
        {check.ready ? (
          <button type="button" className="btn shrink-0 py-2" onClick={() => setOpen("finish")} data-testid="finish">
            Finish round
          </button>
        ) : (
          <button type="button" className="btn shrink-0 py-2" onClick={() => setOpen("hole")} data-testid="add-score" disabled={!inRound}>
            {flaggedHere ? "Agree score" : allIn ? "Change" : "Add score"}
          </button>
        )}
      </Bar>

      {open && (
        <Sheet onClose={() => setOpen(null)}>
          {open === "hole" && (
            <HoleEntry
              key={`${hole}:${card.version}`}
              hole={hole}
              par={par[hole - 1]}
              si={si[hole - 1]}
              players={card.players}
              memberId={memberId}
              busy={busy}
              error={error}
              onAgree={async (playerId, strokes) => {
                setBusy(true);
                const r = await agreeHole(slug, card.id, playerId, hole, strokes).catch(
                  () => ({ error: "No signal. Try again in a moment." }) as { error: string; card?: LiveCard },
                );
                if (r.card) setCard(r.card);
                setError(r.error ?? null);
                setBusy(false);
              }}
              onSave={async (rows) => {
                await save(rows);
                setOpen(null);
                if (nextHole) router.push(`/${slug}/course/${nextHole}`);
                else setOpen("card");
              }}
              onCard={() => setOpen("card")}
            />
          )}
          {open === "card" && (
            <CardView
              slug={slug}
              card={card}
              par={par}
              hole={hole}
              memberId={memberId}
              onLeave={async () => {
                const alone = me && card.players.filter((p) => p.memberId).length === 1;
                if (!confirm(alone ? "Throw away this round?" : "Leave this group's card? The others can carry on.")) return;
                await leaveGroup(slug, card.id);
                setCard(null);
                setOpen(null);
                router.refresh();
              }}
            />
          )}
          {open === "finish" && (
            <div className="space-y-3" data-testid="finish-form">
              <h2 className="text-lg font-semibold">Finish the round</h2>
              <ul className="list">
                {card.players.map((p) => {
                  const t = totals(p, par);
                  return (
                    <li key={p.id} className="row justify-between">
                      <span className="truncate">
                        {p.name}
                        {p.guest && <span className="text-xs text-muted"> · guest</span>}
                      </span>
                      <strong>
                        {t.strokes} <span className="font-normal text-muted">({toParText(t.toPar)})</span>
                      </strong>
                    </li>
                  );
                })}
              </ul>
              <p className="text-sm text-muted">
                {card.players.filter((p) => p.memberId).length > 1
                  ? "Each member's score counts once a playing partner confirms it."
                  : "With no other member in the group, the secretary approves your score."}
              </p>
              {error && <p className="text-sm text-red-700">{error}</p>}
              <button
                type="button"
                className="btn w-full"
                disabled={busy}
                data-testid="finish-send"
                onClick={async () => {
                  setBusy(true);
                  const r = await finishGroup(slug, card.id).catch(() => ({ error: "No signal. Try again in a moment." }));
                  setBusy(false);
                  if (r.error) return setError(r.error);
                  setOpen(null);
                  router.push(`/${slug}/golf?saved=1`);
                }}
              >
                {busy ? "Sending…" : "Finish and send"}
              </button>
              <button type="button" className="btn-quiet w-full" onClick={() => setOpen("card")}>Check the card</button>
            </div>
          )}
        </Sheet>
      )}
    </>
  );
}

function Finished({ slug, card, memberId, par }: { slug: string; card: LiveCard; memberId: string; par: number[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const toConfirm = card.players.filter((p) => p.memberId && p.memberId !== memberId && p.roundStatus === "pending" && p.accepted);
  const inIt = card.players.some((p) => p.memberId === memberId);
  const mine = card.players.find((p) => p.memberId === memberId && p.roundId && p.roundStatus === "pending" && !p.accepted);
  return (
    <Bar>
      <span className="min-w-0 text-sm">
        <span className="block font-semibold">Round finished</span>
        <span className="block truncate text-xs text-muted">
          {card.players.map((p) => `${firstName(p.name)} ${totals(p, par).strokes}`).join(" · ")}
        </span>
      </span>
      {mine ? (
        <Link href={`/${slug}/scores/${mine.roundId}`} className="btn shrink-0 py-2" data-testid="check-mine">Check my score</Link>
      ) : inIt && toConfirm.length > 0 ? (
        <button
          type="button"
          className="btn shrink-0 py-2"
          disabled={busy}
          data-testid="confirm-group"
          onClick={async () => {
            setBusy(true);
            await confirmGroupRounds(slug, card.id);
            setBusy(false);
            router.refresh();
          }}
        >
          Confirm their scores
        </button>
      ) : (
        <Link href={`/${slug}/golf`} className="btn-quiet shrink-0">My golf</Link>
      )}
    </Bar>
  );
}

function Bar({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div className="h-20" aria-hidden />
      <div
        className="fixed inset-x-0 bottom-[calc(var(--nav-h)+env(safe-area-inset-bottom))] z-30 border-t border-line bg-white/95 backdrop-blur md:bottom-0 print:hidden"
        data-testid="score-bar"
      >
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-2">{children}</div>
      </div>
    </>
  );
}

function Sheet({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40" onClick={onClose} role="dialog" aria-modal="true">
      <div
        className="relative max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]"
        onClick={(e) => e.stopPropagation()}
        data-testid="score-sheet"
      >
        <button type="button" aria-label="Close" className="absolute top-2 right-2 size-11 text-2xl text-neutral-400" onClick={onClose}>
          ×
        </button>
        {children}
      </div>
    </div>
  );
}

function HoleEntry({
  hole,
  par,
  si,
  players,
  memberId,
  busy,
  error,
  onAgree,
  onSave,
  onCard,
}: {
  hole: number;
  par: number;
  si: number;
  players: LivePlayer[];
  memberId: string;
  busy: boolean;
  error: string | null;
  onAgree: (playerId: string, strokes: number) => void;
  onSave: (rows: Row[]) => void;
  onCard: () => void;
}) {
  const start = (s: HoleScore | undefined) => (s?.state === "ok" ? { strokes: s.strokes, putts: s.putts ?? 2 } : { strokes: par, putts: 2 });
  const [vals, setVals] = useState<Record<string, { strokes: number; putts: number }>>(() =>
    Object.fromEntries(players.map((p) => [p.id, start(p.holes[hole])])),
  );
  const [touched, setTouched] = useState<string[]>([]);
  const set = (id: string, v: { strokes: number; putts: number }) => {
    if (!touched.includes(id)) setTouched([...touched, id]);
    setVals({ ...vals, [id]: { strokes: v.strokes, putts: Math.min(v.putts, v.strokes) } });
  };
  const flagged = players.filter((p) => p.holes[hole]?.state === "flagged");
  // Me first, then the rest in card order.
  const list = [...players].sort((a, b) => Number(b.memberId === memberId) - Number(a.memberId === memberId));

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold">
        Hole {hole} <span className="text-sm font-normal text-muted">· Par {par} · Index {si}</span>
      </h2>

      {flagged.map((p) => {
        const s = p.holes[hole] as Extract<HoleScore, { state: "flagged" }>;
        return (
          <div key={p.id} className="rounded-xl bg-amber-50 p-3" data-testid="flag">
            <p className="text-sm text-amber-900">Two scores for {p.memberId === memberId ? "you" : firstName(p.name)}. Tap the right one:</p>
            <div className="mt-2 flex gap-2">
              {s.options.map((o) => (
                <button key={o.strokes} type="button" className="btn-quiet flex-1 text-lg" disabled={busy} onClick={() => onAgree(p.id, o.strokes)}>
                  {o.strokes}
                </button>
              ))}
            </div>
          </div>
        );
      })}

      {list
        .filter((p) => p.holes[hole]?.state !== "flagged")
        .map((p) => (
          <div key={p.id} className="border-b border-line pb-3 last:border-0" data-testid="player-row">
            <div className="mb-1 flex items-baseline justify-between">
              <span className="font-medium">
                {p.memberId === memberId ? "You" : p.name}
                {p.guest && <span className="text-xs text-muted"> · guest</span>}
              </span>
              {p.holes[hole]?.state === "ok" && !touched.includes(p.id) && <span className="text-xs text-green-700">entered</span>}
            </div>
            <div className="flex items-center justify-between gap-2">
              <Stepper label="Strokes" value={vals[p.id].strokes} min={1} max={20} big onChange={(v) => set(p.id, { ...vals[p.id], strokes: v })} />
              <Stepper label="Putts" value={vals[p.id].putts} min={0} max={Math.min(10, vals[p.id].strokes)} onChange={(v) => set(p.id, { ...vals[p.id], putts: v })} />
            </div>
          </div>
        ))}

      {error && <p className="text-sm text-red-700">{error}</p>}
      <button
        type="button"
        className="btn w-full text-lg"
        disabled={busy}
        data-testid="save-hole"
        onClick={() =>
          onSave(
            players
              // An untouched score someone already entered is left as it is.
              .filter((p) => p.holes[hole]?.state !== "flagged" && (touched.includes(p.id) || p.memberId === memberId || p.holes[hole]?.state !== "ok"))
              .map((p) => ({
                playerId: p.id,
                strokes: vals[p.id].strokes,
                putts: vals[p.id].putts,
                // Left at par for someone else: their own entry wins without a flag.
                assumed: !touched.includes(p.id) && p.memberId !== memberId,
              })),
          )
        }
      >
        {busy ? "Saving…" : "Save · next hole"}
      </button>
      <button type="button" className="w-full text-center text-sm text-brand" onClick={onCard}>
        See the card
      </button>
    </div>
  );
}

function Stepper({ label, value, min, max, onChange, big }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void; big?: boolean }) {
  return (
    <div className="flex items-center gap-1.5" data-testid={label.toLowerCase()}>
      <span className="w-10 text-xs text-muted">{label}</span>
      <button type="button" aria-label={`${label}: one less`} className={`btn-quiet px-0 text-xl ${big ? "size-12" : "size-10"}`} disabled={value <= min} onClick={() => onChange(Math.max(min, value - 1))}>
        −
      </button>
      <span className={`text-center font-semibold ${big ? "w-8 text-3xl" : "w-6 text-xl"}`} data-testid={`${label.toLowerCase()}-value`}>
        {value}
      </span>
      <button type="button" aria-label={`${label}: one more`} className={`btn-quiet px-0 text-xl ${big ? "size-12" : "size-10"}`} disabled={value >= max} onClick={() => onChange(Math.min(max, value + 1))}>
        +
      </button>
    </div>
  );
}

function CardView({
  slug,
  card,
  par,
  hole,
  memberId,
  onLeave,
}: {
  slug: string;
  card: LiveCard;
  par: number[];
  hole: number;
  memberId: string;
  onLeave: () => void;
}) {
  const nines = card.holes === 18 ? [card.order.slice(0, 9), card.order.slice(9)] : [card.order];
  return (
    <div className="space-y-3" data-testid="card-view">
      <h2 className="text-lg font-semibold">The card</h2>
      {nines.map((nine, n) => (
        <table key={n} className="w-full table-fixed text-center text-[13px]">
          <thead>
            <tr className="text-[11px] text-muted">
              <th className="w-14" />
              {nine.map((h) => (
                <th key={h} className={`py-1 font-normal ${h === hole ? "font-bold text-brand" : ""}`}>
                  <Link href={`/${slug}/course/${h}`}>{h}</Link>
                </th>
              ))}
            </tr>
            <tr className="text-[11px] text-muted">
              <th className="text-left font-normal">Par</th>
              {nine.map((h) => (
                <td key={h}>{par[h - 1]}</td>
              ))}
            </tr>
          </thead>
          <tbody>
            {card.players.map((p) => (
              <tr key={p.id} className="border-t border-line">
                <th className="truncate py-1.5 text-left text-xs font-medium">{p.memberId === memberId ? "You" : shortName(p)}</th>
                {nine.map((h) => {
                  const s = p.holes[h];
                  return (
                    <td
                      key={h}
                      className={s?.state === "flagged" ? "bg-amber-100 font-bold text-amber-900" : s?.state === "ok" && s.strokes < par[h - 1] ? "text-green-700" : ""}
                    >
                      {s?.state === "ok" ? s.strokes : s?.state === "flagged" ? "!" : "·"}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      ))}
      <p className="text-xs text-muted">! means two different scores; open that hole to agree.</p>
      <button type="button" className="w-full text-center text-sm text-red-700" onClick={onLeave}>
        Leave this round
      </button>
    </div>
  );
}
