"use client";

import Link from "@/components/ui/Link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { addPlayer, agreeHole, answerTurn, findMembers, finishGroup, leaveGroup, saveHoleScores } from "@/lib/play-actions";
import { acceptRound, confirmGroupRounds } from "@/lib/score-actions";
import type { LiveCard, LivePlayer } from "@/lib/play-data";
import { asksAtTurn, atTurn, groupReady, holesFor, roundFor, scoreTarget, toParText, type Gap, type HoleScore } from "@/lib/play";
import { resultName } from "./ScoreMark";
import CardList from "./CardList";
import { cardTotals } from "@/lib/card-score";

const POLL_MS = 15000;

/** The latest card (null if this member isn't on it). Throws when there is no signal. */
async function getCard(slug: string, groupId: string): Promise<LiveCard | null> {
  const r = await fetch(`/api/play/card?club=${encodeURIComponent(slug)}&g=${encodeURIComponent(groupId)}`, { cache: "no-store" });
  if (!r.ok) return null;
  return ((await r.json()) as { card: LiveCard | null }).card;
}
type Row = { playerId: string; strokes: number | null; putts: number | null; assumed?: boolean };
type Pending = { groupId: string; hole: number; rows: Row[] };

const firstName = (n: string) => n.split(" ")[0];
/** Window events between the hole map's Scorecard box and this bar. */
export const OPEN_CARD_EVENT = "teeslot:open-card";
export const CARD_STATE_EVENT = "teeslot:card-state";
const shortName = (p: LivePlayer) => (p.guest ? p.name : firstName(p.name));
/** Initials for the score bar: "Nasir Mohideen" -> "NM", titles like "Dr." left out. */
const initials = (p: LivePlayer) =>
  p.name
    .split(/\s+/)
    .filter((w) => w && !/^(dr|mr|mrs|ms|prof)\.?$/i.test(w))
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("") || "?";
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

/** Holes still holding up the finish, one row per hole, naming whose score is missing or doesn't match. */
function gapRows(gaps: Gap[]) {
  const rows: { hole: number; kind: Gap["kind"]; names: string }[] = [];
  for (const g of gaps) {
    const name = firstName(g.name ?? "");
    const row = rows.find((r) => r.hole === g.hole && r.kind === g.kind);
    if (row) row.names += `, ${name}`;
    else rows.push({ hole: g.hole, kind: g.kind, names: name });
  }
  return rows;
}

/** Agreed strokes per hole for a player. */
function agreed(p: LivePlayer): Record<number, number> {
  const out: Record<number, number> = {};
  for (const [h, s] of Object.entries(p.holes)) if (s.state === "ok") out[Number(h)] = s.strokes;
  return out;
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
  hcps = {},
  hcpNote = null,
  onHole,
  stripCard = false,
  extra = null,
  idle = null,
  lean = false,
}: {
  slug: string;
  memberId: string;
  hole: number;
  par: number[];
  si: number[];
  initial: LiveCard | null;
  /** Course handicap by member id; members without one get gross only. */
  hcps?: Record<string, number>;
  hcpNote?: string | null;
  /**
   * Moves to another hole on the phone (the hole map); without it the page changes. `scored` is the hole the group
   * has just scored when that is why they are moving on.
   */
  onHole?: (hole: number, scored?: number) => void;
  /** What the bar shows while no score is being kept (the hole map's own: Measure shot and Keep score). */
  idle?: React.ReactNode;
  /** This person only sees Play: after a round they go back there, not to My golf. */
  lean?: boolean;
  /** The hole map shows its own Scorecard box in the right-hand strip, so the bar leaves its Card button out. */
  stripCard?: boolean;
  /** Something to sit beside Add score in the bottom row (the hole map's Mark ball button). */
  extra?: React.ReactNode;
}) {
  const hcpOf = (p: LivePlayer) => (p.memberId && p.memberId in hcps ? hcps[p.memberId] : null);
  const router = useRouter();
  const [card, setCard] = useState<LiveCard | null>(initial);
  const [open, setOpen] = useState<"hole" | "card" | "finish" | "add" | "turn" | null>(null);
  // The hole map has its own Scorecard box in the right-hand strip: it opens the card here, and is shown only
  // while there is a card to open.
  useEffect(() => {
    const show = () => setOpen("card");
    window.addEventListener(OPEN_CARD_EVENT, show);
    return () => window.removeEventListener(OPEN_CARD_EVENT, show);
  }, []);
  // The hole map follows the card: whether there is one (its Scorecard box) and which hole is being played.
  useEffect(() => {
    window.dispatchEvent(new CustomEvent(CARD_STATE_EVENT, { detail: card }));
  }, [card]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const id = card?.id;
  // The hole in the score sheet when the player picked one themself (from the card, a gap, or the sheet's arrows).
  // The map stays on the hole they are playing.
  // While the sheet is open its hole stays put, even if the player walks onto the next hole meanwhile.
  const [picked, setPicked] = useState<number | null>(null);
  useEffect(() => {
    if (open !== "hole") setPicked(null);
  }, [open, hole]);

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
      latest = (await getCard(slug, id)) ?? latest;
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

  // At the turn of an 18-hole round, every phone in the group asks once: play on, or finish after 9?
  const turnNow = !!card && card.status === "playing" && atTurn(card);
  useEffect(() => {
    if (!turnNow || open || !id) return;
    const key = `teeslot:turn:${id}`;
    try {
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, "1");
    } catch {}
    setOpen("turn");
  }, [turnNow, open, id]);

  if (!card || card.status === "abandoned")
    return (
      <Bar>
        {idle ?? (
          <>
            <span className="min-w-0 pl-2 text-sm text-muted">Keep score for your group as you play</span>
            <Link href={`/${slug}/play?score=1`} className="btn shrink-0 rounded-xl px-4" data-testid="start-round">Keep score</Link>
          </>
        )}
      </Bar>
    );

  const me = card.players.find((p) => p.memberId === memberId);
  const check = groupReady(card.order, card.players);
  // The hole to score. The map follows the player, and a hole is often scored on the next tee: so it is the hole on
  // screen, or the one before it while that has no score. Scoring is never a must: the map moves on without it.
  const mine = me ?? card.players[0];
  const viewed = hole;
  const target = picked ?? scoreTarget(holesFor(card.order, mine?.fromHole, mine?.toHole), viewed, (h) => (mine?.holes[h]?.state ?? "empty") !== "empty");
  // Someone who joined part way round only has holes from where they joined.
  const playingHere = card.players.filter((p) => holesFor(card.order, p.fromHole, p.toHole).includes(target));
  const flaggedHere = playingHere.filter((p) => p.holes[target]?.state === "flagged").length;
  const allIn = playingHere.length > 0 && playingHere.every((p) => p.holes[target]?.state === "ok");
  const inRound = card.order.includes(target);
  const at = card.order.indexOf(target);
  const nextHole = card.order[at + 1];
  const isLast = card.order[card.order.length - 1] === target;
  const goHole = (h: number, scored?: number) => {
    setOpen(null);
    setError(null);
    if (onHole) onHole(h, scored);
    else router.push(`/${slug}/course/${h}`);
  };
  /** Score a hole the player picks (from the card, or one holding up the finish) without moving the map. */
  const enter = (h: number) => {
    setError(null);
    if (!onHole && h !== viewed) return router.push(`/${slug}/course/${h}`);
    setPicked(h);
    setOpen("hole");
  };
  const alone = !!me && card.players.filter((p) => p.memberId && p.toHole == null).length === 1;
  /** Leave the round, keeping the holes scored (the last member out ends it). */
  const leave = async () => {
    if (!confirm(alone ? "End this round now? The holes you scored are kept." : "Exit this round? Your holes stay on the card and the group plays on.")) return;
    setBusy(true);
    await leaveGroup(slug, card.id).catch(() => null);
    setBusy(false);
    setCard(null);
    setOpen(null);
    if (lean) router.push(`/${slug}/play`);
    router.refresh();
  };

  async function save(rows: Row[]): Promise<LiveCard | null> {
    setBusy(true);
    setError(null);
    try {
      const r = await saveHoleScores(slug, card!.id, target, rows);
      if (r.error) setError(r.error);
      if (r.card) setCard(r.card);
      setBusy(false);
      return r.card ?? null;
    } catch {
      // No signal: keep it on the phone and send it with the next check.
      writePending(memberId, [...readPending(memberId), { groupId: card!.id, hole: target, rows }]);
      setOffline(true);
      setCard({
        ...card!,
        players: card!.players.map((p) => {
          const row = rows.find((x) => x.playerId === p.id);
          return row?.strokes ? { ...p, holes: { ...p.holes, [target]: { state: "ok", strokes: row.strokes, putts: row.putts } } } : p;
        }),
      });
    }
    setBusy(false);
    return null;
  }

  const cardView = (onLeave?: () => void) => (
    <CardView
      card={card}
      par={par}
      si={si}
      hcpOf={hcpOf}
      hcpNote={hcpNote}
      hole={viewed}
      memberId={memberId}
      onLeave={onLeave}
      onAdd={onLeave && !me?.guest && card.status === "playing" && card.players.length < 8 ? () => setOpen("add") : undefined}
      onEnter={onLeave ? enter : undefined}
    />
  );

  if (card.status === "finished")
    return (
      <>
        <Finished slug={slug} card={card} memberId={memberId} par={par} lean={lean} onCard={() => setOpen("card")} />
        {open === "card" && <Sheet onClose={() => setOpen(null)}>{cardView()}</Sheet>}
      </>
    );

  return (
    <>
      <Bar tall>
        {/* Two rows (Nasir chose layout B): every player's gross total and + or − par, big, with the card button at
            the end; then one wide button to score the hole. */}
        <div className="flex items-stretch gap-2">
          <button
            type="button"
            className={`grid min-w-0 flex-1 gap-1 text-left`}
            style={{ gridTemplateColumns: `repeat(${Math.min(4, Math.max(1, card.players.length))}, minmax(0, 1fr))` }}
            onClick={() => setOpen("card")}
            data-testid="running"
          >
            {card.players.slice(0, 4).map((p) => {
              const t = totals(p, par);
              return (
                <span key={p.id} className="min-w-0 px-1.5 pt-0.5" data-testid="bar-player">
                  <span className="block truncate text-[11px] font-semibold tracking-wide text-muted uppercase">
                    {p.memberId === memberId ? "You" : initials(p)}
                  </span>
                  <span className="flex items-baseline gap-1 whitespace-nowrap">
                    <strong className="text-[1.375rem] leading-none tabular-nums text-ink">{t.thru ? t.strokes : "–"}</strong>
                    {t.thru > 0 && (
                      <span className={`text-[15px] font-bold tabular-nums ${t.toPar < 0 ? "text-brand" : t.toPar > 0 ? "text-red-700" : "text-muted"}`}>
                        {toParText(t.toPar)}
                      </span>
                    )}
                  </span>
                </span>
              );
            })}
          </button>
          {!stripCard && <CardButton onClick={() => setOpen("card")} />}
        </div>
        {(card.players.length > 4 || check.flagged > 0 || offline) && (
          <p className={`truncate px-1.5 text-xs ${check.flagged || offline ? "font-medium text-amber-700" : "text-muted"}`}>
            {check.flagged ? `${check.flagged} ${check.flagged === 1 ? "score" : "scores"} to agree · ` : ""}
            {offline ? "No signal, scores kept on this phone · " : ""}
            {card.players.length > 4 ? `+${card.players.length - 4} more on the card` : ""}
          </p>
        )}
        <div className="flex gap-1.5">
          {extra}
          {check.ready || (isLast && allIn) ? (
            <button type="button" className="btn min-w-0 flex-1 rounded-xl px-3" onClick={() => setOpen("finish")} data-testid="finish">
              Finish round
            </button>
          ) : (
            <button
              type="button"
              className={`btn min-w-0 flex-1 rounded-xl px-3 ${flaggedHere ? "bg-amber-500 hover:bg-amber-600" : ""}`}
              onClick={() => {
                setPicked(target);
                setOpen("hole");
              }}
              data-testid="add-score"
              disabled={!inRound}
            >
              {flaggedHere ? "Agree score" : allIn ? "Change" : "Add score"} · hole {target}
            </button>
          )}
        </div>
      </Bar>

      {open && (
        <Sheet onClose={() => setOpen(null)}>
          {open === "hole" && (
            <HoleEntry
              key={`${target}:${card.version}`}
              hole={target}
              par={par[target - 1]}
              si={si[target - 1]}
              onPrev={at > 0 ? () => setPicked(card.order[at - 1]) : undefined}
              onNext={nextHole ? () => setPicked(nextHole) : undefined}
              players={playingHere}
              memberId={memberId}
              busy={busy}
              error={error}
              onAgree={async (playerId, strokes) => {
                setBusy(true);
                const r = await agreeHole(slug, card.id, playerId, target, strokes).catch(
                  () => ({ error: "No signal. Try again in a moment." }) as { error: string; card?: LiveCard },
                );
                if (r.card) setCard(r.card);
                setError(r.error ?? null);
                setBusy(false);
              }}
              onSave={async (rows) => {
                // A first score moves on to the next hole; changing a hole already scored stays on it.
                const changing = playingHere.some((p) => p.holes[target] && p.holes[target].state !== "empty");
                const saved = await save(rows);
                setOpen(null);
                // Ninth hole of an 18-hole round: ask whether to play on or finish here.
                if (!changing && asksAtTurn(card) && !card.turnAnswered && !card.endedAfter && target === card.order[8]) {
                  try {
                    localStorage.setItem(`teeslot:turn:${card.id}`, "1");
                  } catch {}
                  setOpen("turn");
                }
                // Every score is in (this was the last hole, or the last gap filled): straight to Finish.
                else if (saved && groupReady(saved.order, saved.players).ready) setOpen("finish");
                // The hole on screen scored: on to the next. An earlier hole scored (from the next tee): stay here.
                else if (nextHole && !changing && target === viewed) goHole(nextHole, target);
                else if (!nextHole) setOpen("finish");
              }}
              onCard={() => setOpen("card")}
            />
          )}
          {open === "card" && (
            <>
              {cardView(leave)}
              <button
                type="button"
                className="btn mt-4 min-h-14 w-full text-lg"
                onClick={() => {
                  setError(null);
                  setOpen("finish");
                }}
                data-testid="card-finish"
              >
                Finish round
              </button>
            </>
          )}
          {open === "add" && (
            <AddPlayer
              slug={slug}
              groupId={card.id}
              hole={card.order.includes(viewed) ? viewed : (card.order.find((h) => card.players.some((p) => p.holes[h]?.state !== "ok")) ?? card.order[0])}
              onAdded={(c) => {
                setCard(c);
                setOpen("card");
              }}
            />
          )}
          {open === "turn" && (
            <TurnPrompt
              busy={busy}
              error={error}
              onAnswer={async (choice) => {
                setBusy(true);
                setError(null);
                const r = await answerTurn(slug, card.id, choice).catch(() => ({ error: "No signal. Try again in a moment." }) as { error: string; card?: LiveCard });
                setBusy(false);
                if (r.error) return setError(r.error);
                if (r.card) setCard(r.card);
                if (choice === "nine") setOpen("finish");
                else {
                  const tenth = card.order[9];
                  if (tenth) goHole(tenth, card.order[8]);
                  else setOpen(null);
                }
              }}
            />
          )}
          {open === "finish" && (
            <div className="space-y-4" data-testid="finish-form">
              <h2 className="text-xl font-semibold tracking-tight">Finish the round</h2>
              <ul className="list">
                {card.players.map((p) => {
                  const t = cardTotals(agreed(p), par, si, hcpOf(p));
                  const counts = !p.memberId || roundFor(holesFor(card.order, p.fromHole, p.toHole)) != null;
                  return (
                    <li key={p.id} className="row justify-between">
                      <span className="min-w-0">
                        <span className="block truncate font-medium">
                          {p.memberId === memberId ? "You" : p.name}
                          {p.guest && <span className="text-xs font-normal text-muted"> · guest</span>}
                        </span>
                        <span className="block text-xs text-muted" data-testid="finish-net">
                          {t.net != null ? `Net ${t.net} (${toParText(t.netToPar)}) · ${t.points} pts` : "Gross only: no handicap yet"}
                        </span>
                        {!counts && (
                          <span className="block text-xs font-medium text-amber-700" data-testid="no-count">
                            Not a full front or back nine: kept on the card, not for handicap
                          </span>
                        )}
                      </span>
                      <span className="flex shrink-0 items-baseline gap-2">
                        <strong className="text-2xl tabular-nums">{t.gross}</strong>
                        <span className={`w-9 text-right text-sm font-medium ${t.grossToPar < 0 ? "text-brand" : "text-muted"}`}>{toParText(t.grossToPar)}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
              <p className="text-sm text-muted">
                {me?.guest
                  ? "Guest rounds are casual: they don't count for competitions or handicaps."
                  : card.players.filter((p) => p.memberId && !p.guest).length > 1
                    ? "Each member's score counts once a playing partner attests it."
                    : "With no other member in the group, the secretary approves your score."}
              </p>
              {!check.ready && (
                <div className="space-y-2" data-testid="finish-gaps">
                  <p className="font-semibold text-amber-800">
                    {check.missing && check.flagged
                      ? "Some scores are missing or don't match."
                      : check.flagged
                        ? "Some scores don't match. Agree on them first."
                        : "Some scores are missing."}
                  </p>
                  {gapRows(check.gaps).slice(0, 6).map((g) => (
                    <button
                      key={`${g.hole}:${g.kind}`}
                      type="button"
                      className="flex min-h-14 w-full items-center justify-between gap-3 rounded-[var(--radius-control)] bg-amber-50 px-4 text-left active:bg-amber-100"
                      onClick={() => enter(g.hole)}
                      data-testid="finish-gap"
                    >
                      <span className="min-w-0">
                        <span className="block text-lg font-semibold">Hole {g.hole}</span>
                        <span className="block truncate text-sm text-muted">
                          {g.kind === "flagged" ? "Two scores for " : "No score for "}
                          {g.names}
                        </span>
                      </span>
                      <span className="shrink-0 text-base font-semibold text-brand">Go ›</span>
                    </button>
                  ))}
                  {gapRows(check.gaps).length > 6 && (
                    <p className="text-sm text-muted">and more holes after these</p>
                  )}
                </div>
              )}
              {error && <p className="text-sm text-red-700">{error}</p>}
              <button
                type="button"
                className="btn min-h-14 w-full text-lg"
                disabled={busy || !check.ready}
                data-testid="finish-send"
                onClick={async () => {
                  setBusy(true);
                  // Send any score kept on the phone during a lost signal first.
                  if (readPending(memberId).length) await sync();
                  const r = await finishGroup(slug, card.id).catch(() => ({ error: "No signal. Try again in a moment." }));
                  setBusy(false);
                  if (r.error) return setError(r.error);
                  setOpen(null);
                  // Guests' rounds are casual: back to Play (they see nothing else). So do members who only see Play.
                  router.push(me?.guest || lean ? `/${slug}/play?saved=1` : `/${slug}/golf?saved=1`);
                }}
              >
                {busy ? "Sending…" : "Finish and send"}
              </button>
              <button type="button" className="btn-quiet w-full" onClick={() => setOpen("card")}>Check the card</button>
              {/* Scoring is never a must: a round with holes missing can still be ended, keeping what was scored. */}
              {!check.ready && me && (
                <button type="button" className="min-h-12 w-full text-center text-base font-medium text-red-700" disabled={busy} onClick={leave} data-testid="end-round">
                  {alone ? "End round, keep the holes scored" : "Leave the round, keep my holes"}
                </button>
              )}
              {card.endedAfter && (
                <button
                  type="button"
                  className="min-h-11 w-full text-center text-sm font-medium text-brand"
                  disabled={busy}
                  data-testid="play-on-instead"
                  onClick={async () => {
                    setBusy(true);
                    const r = await answerTurn(slug, card.id, "on").catch(() => ({ error: "No signal. Try again in a moment." }) as { error: string; card?: LiveCard });
                    setBusy(false);
                    if (r.error) return setError(r.error);
                    if (r.card) setCard(r.card);
                    setError(null);
                    const next = (r.card ?? card).order[9];
                    if (next) goHole(next);
                    else setOpen(null);
                  }}
                >
                  Play on to 18 instead
                </button>
              )}
            </div>
          )}
        </Sheet>
      )}
    </>
  );
}

function Finished({ slug, card, memberId, par, lean, onCard }: { slug: string; card: LiveCard; memberId: string; par: number[]; lean: boolean; onCard: () => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const toConfirm = card.players.filter((p) => p.memberId && p.memberId !== memberId && p.roundStatus === "pending" && p.accepted);
  const inIt = card.players.some((p) => p.memberId === memberId);
  const [accepted, setAccepted] = useState(false);
  const mine = accepted ? undefined : card.players.find((p) => p.memberId === memberId && p.roundId && p.roundStatus === "pending" && !p.accepted);
  const me = card.players.find((p) => p.memberId === memberId);
  const toPlay = !!me?.guest || lean;
  return (
    <Bar>
      <CardButton onClick={onCard} />
      <span className="min-w-0 flex-1 py-1 text-sm">
        <span className="block font-semibold">Round finished</span>
        <span className="mt-0.5 block truncate text-xs text-muted">
          {card.players.map((p) => `${firstName(p.name)} ${totals(p, par).strokes}`).join(" · ")}
        </span>
      </span>
      {mine && lean ? (
        // Someone who only sees Play has no Scores pages: they accept their score here, in one tap.
        <button
          type="button"
          className="btn shrink-0 rounded-xl px-4"
          disabled={busy}
          data-testid="accept-mine"
          onClick={async () => {
            setBusy(true);
            await acceptRound(slug, mine.roundId!, true).catch(() => null);
            setBusy(false);
            setAccepted(true);
            router.refresh();
          }}
        >
          My score is right
        </button>
      ) : mine ? (
        <Link href={`/${slug}/scores/${mine.roundId}`} className="btn shrink-0 py-2" data-testid="check-mine">Check my score</Link>
      ) : inIt && toConfirm.length > 0 ? (
        <button
          type="button"
          className="btn shrink-0 rounded-xl px-4"
          disabled={busy}
          data-testid="confirm-group"
          onClick={async () => {
            setBusy(true);
            await confirmGroupRounds(slug, card.id);
            setBusy(false);
            router.refresh();
          }}
        >
          Attest their scores
        </button>
      ) : (
        <Link href={`/${slug}/${toPlay ? "play" : "golf"}`} className="btn-quiet shrink-0 rounded-xl">{toPlay ? "Play" : "My golf"}</Link>
      )}
    </Bar>
  );
}

/** The scorecard icon: opens the group's card from any hole. */
function CardButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="See the card"
      className="flex size-12 shrink-0 flex-col items-center justify-center rounded-[var(--radius-control)] bg-brand-soft text-brand active:bg-brand-tint"
      data-testid="card-button"
    >
      <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <rect x="3.5" y="4" width="17" height="16" rx="2.5" />
        <path d="M3.5 9h17M3.5 14.5h17M9 4v16M14.5 4v16" />
      </svg>
      <span className="text-[10px] leading-none font-semibold">Card</span>
    </button>
  );
}

function Bar({ children, tall = false }: { children: React.ReactNode; tall?: boolean }) {
  return (
    <>
      <div className={tall ? "h-36" : "h-24"} aria-hidden />
      {/* Floats just above the tab bar, clear of the round Play button, so nothing sits under it.
          The full-screen hole map has no tab bar and sets --bar-lift to sit it at the bottom. */}
      <div
        className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--bar-lift,calc(var(--nav-h)+2.25rem))+env(safe-area-inset-bottom))] z-30 px-3 md:bottom-4 print:hidden"
        data-testid="score-bar"
      >
        <div className={`pointer-events-auto mx-auto flex max-w-2xl ${tall ? "flex-col gap-1" : "items-center justify-between gap-3"} rounded-[1.75rem] border border-white/60 bg-white/85 p-2 shadow-[0_12px_32px_-8px_rgb(0_0_0/0.45),0_2px_6px_rgb(0_0_0/0.12)] ring-1 ring-black/5 backdrop-blur-xl`}>
          {children}
        </div>
      </div>
    </>
  );
}

function Sheet({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/45" onClick={onClose} role="dialog" aria-modal="true">
      <div
        className="relative max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-[1.75rem] bg-white px-5 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        data-testid="score-sheet"
      >
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-line-strong" aria-hidden />
        <button
          type="button"
          aria-label="Close"
          className="absolute top-3 right-3 z-20 flex size-10 items-center justify-center rounded-full bg-sunken text-xl text-muted"
          onClick={onClose}
        >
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
  onPrev,
  onNext,
}: {
  hole: number;
  par: number;
  si: number;
  /** Turn to the hole before or after in the round, to score that one instead. */
  onPrev?: () => void;
  onNext?: () => void;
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
      <div className="flex items-center gap-1.5 pr-12" data-testid="entry-head">
        <SheetArrow dir="prev" onClick={onPrev} />
        <h2 className="min-w-[5.5rem] text-center text-2xl font-semibold tracking-tight" data-testid="entry-hole">Hole {hole}</h2>
        <SheetArrow dir="next" onClick={onNext} />
        <span className="pill ml-1">Par {par}</span>
        <span className="pill bg-sunken text-muted">Index {si}</span>
      </div>

      {flagged.map((p) => {
        const s = p.holes[hole] as Extract<HoleScore, { state: "flagged" }>;
        return (
          <div key={p.id} className="rounded-2xl border border-amber-200 bg-amber-50 p-4" data-testid="flag">
            <p className="text-sm font-medium text-amber-900">Two scores for {p.memberId === memberId ? "you" : firstName(p.name)}. Tap the right one:</p>
            <div className="mt-3 flex gap-2">
              {s.options.map((o) => (
                <button
                  key={o.strokes}
                  type="button"
                  className="flex min-h-16 flex-1 flex-col items-center justify-center rounded-xl border border-amber-300 bg-white font-semibold text-ink active:bg-amber-100 disabled:opacity-50"
                  disabled={busy}
                  onClick={() => onAgree(p.id, o.strokes)}
                >
                  <span className="text-3xl leading-none tabular-nums">{o.strokes}</span>
                  <span className="mt-1 text-xs font-medium text-muted">{resultName(o.strokes, par)}</span>
                </button>
              ))}
            </div>
          </div>
        );
      })}

      {list
        .filter((p) => p.holes[hole]?.state !== "flagged")
        .map((p) => (
          <div key={p.id} className="card px-2.5 py-3" data-testid="player-row">
            <div className="mb-2 flex items-baseline justify-between gap-2 px-1.5">
              <span className="min-w-0 truncate font-semibold">
                {p.memberId === memberId ? "You" : p.name}
                {p.guest && <span className="text-xs font-normal text-muted"> · guest</span>}
              </span>
              {p.holes[hole]?.state === "ok" && !touched.includes(p.id) && (
                <span className="pill shrink-0">Entered</span>
              )}
            </div>
            <div className="flex items-center justify-between gap-2">
              <Stepper
                label="Strokes"
                value={vals[p.id].strokes}
                min={1}
                max={20}
                big
                caption={resultName(vals[p.id].strokes, par)}
                under={vals[p.id].strokes < par}
                onChange={(v) => set(p.id, { ...vals[p.id], strokes: v })}
              />
              <Stepper label="Putts" value={vals[p.id].putts} min={0} max={Math.min(10, vals[p.id].strokes)} caption="Putts" onChange={(v) => set(p.id, { ...vals[p.id], putts: v })} />
            </div>
          </div>
        ))}

      {error && <p className="text-sm text-red-700">{error}</p>}
      <button
        type="button"
        className="btn min-h-14 w-full text-lg"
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
        {busy ? "Saving…" : "Save"}
      </button>
      <button type="button" className="min-h-11 w-full text-center text-sm font-medium text-brand" onClick={onCard}>
        See the card
      </button>
    </div>
  );
}

/** Earlier or later hole, in the score sheet's heading. */
function SheetArrow({ dir, onClick }: { dir: "prev" | "next"; onClick?: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      aria-label={dir === "prev" ? "Score the hole before" : "Score the hole after"}
      className="flex size-11 shrink-0 items-center justify-center rounded-full bg-sunken text-ink active:bg-line disabled:opacity-25"
      data-testid={`entry-${dir}`}
    >
      <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d={dir === "prev" ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"} />
      </svg>
    </button>
  );
}

function Stepper({
  label,
  value,
  min,
  max,
  onChange,
  big,
  caption,
  under,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
  big?: boolean;
  caption: string;
  under?: boolean;
}) {
  const btn = `flex shrink-0 items-center justify-center rounded-full border border-line-strong bg-white text-2xl font-medium text-ink shadow-[var(--shadow-card)] active:bg-sunken disabled:opacity-30 ${
    big ? "size-14" : "size-10"
  }`;
  return (
    <div className="flex items-center gap-1" data-testid={label.toLowerCase()}>
      <button type="button" aria-label={`${label}: one less`} className={btn} disabled={value <= min} onClick={() => onChange(Math.max(min, value - 1))}>
        −
      </button>
      <span className={`flex flex-col items-center ${big ? "w-16" : "w-10"}`}>
        <span className={`font-semibold leading-none tabular-nums ${big ? "text-[2.5rem]" : "text-2xl"}`} data-testid={`${label.toLowerCase()}-value`}>
          {value}
        </span>
        <span className={`mt-1 whitespace-nowrap text-[11px] font-medium ${under ? "text-brand" : "text-muted"}`}>{caption}</span>
      </span>
      <button type="button" aria-label={`${label}: one more`} className={btn} disabled={value >= max} onClick={() => onChange(Math.min(max, value + 1))}>
        +
      </button>
    </div>
  );
}

function CardView({
  card,
  par,
  si,
  hcpOf,
  hcpNote,
  hole,
  memberId,
  onLeave,
  onAdd,
  onEnter,
}: {
  card: LiveCard;
  par: number[];
  si: number[];
  hcpOf: (p: LivePlayer) => number | null;
  hcpNote?: string | null;
  hole: number;
  memberId: string;
  onLeave?: () => void;
  onAdd?: () => void;
  /** Score a hole from its line on the card. */
  onEnter?: (hole: number) => void;
}) {
  return (
    <div className="space-y-4" data-testid="card-view">
      <CardList card={card} par={par} si={si} hcpOf={hcpOf} hole={hole} memberId={memberId} onEnter={onEnter} />
      <CardTotalsTable
        rows={card.players.map((p) => ({ id: p.id, name: p.memberId === memberId ? "You" : shortName(p), hcp: hcpOf(p), t: cardTotals(agreed(p), par, si, hcpOf(p)) }))}
      />
      {hcpNote && <p className="text-xs text-muted" data-testid="hcp-note">{hcpNote}</p>}
      <p className="text-xs text-muted">
        <span className="mr-1 inline-flex size-4 items-center justify-center rounded bg-amber-400 text-[10px] font-bold text-amber-950">!</span>
        means two different scores; open that hole to agree.
      </p>
      {onAdd && (
        <button type="button" className="btn-quiet min-h-12 w-full text-base" onClick={onAdd} data-testid="add-player">
          + Add a player
        </button>
      )}
      {onLeave && (
        <button type="button" className="min-h-11 w-full text-center text-sm font-medium text-red-700" onClick={onLeave}>
          Leave this round
        </button>
      )}
    </div>
  );
}

/** Small "Out · In" figures under a total, when both nines are in. */
export function OutIn({ v }: { v?: (number | null)[] }) {
  if (!v || v.some((x) => x == null)) return null;
  return (
    <span className="block text-xs font-normal text-muted" data-testid="out-in">
      {v[0]} · {v[1]}
    </span>
  );
}

/** Gross, net and Stableford points for everyone on the card, with the handicap the net comes from. */
export function CardTotalsTable({ rows }: { rows: { id: string; name: string; hcp: number | null; t: import("@/lib/card-score").CardTotals }[] }) {
  return (
    <table className="w-full text-sm" data-testid="card-totals">
      <thead>
        <tr className="eyebrow text-muted">
          <th className="py-1.5 pl-2 text-left font-semibold" />
          <th className="w-12 py-1.5 font-semibold">HC</th>
          <th className="w-16 py-1.5 font-semibold">Gross</th>
          <th className="w-16 py-1.5 font-semibold">Net</th>
          <th className="w-12 py-1.5 font-semibold">Pts</th>
        </tr>
      </thead>
      <tbody className="text-center tabular-nums">
        {rows.map(({ id, name, hcp, t }) => (
          <tr key={id} className="border-t border-line">
            <th className="truncate py-2 pl-2 text-left text-[13px] font-semibold">{name}</th>
            <td className="text-muted">{hcp ?? "–"}</td>
            <td className="text-base font-bold">
              {t.thru ? t.gross : "–"}
              <OutIn v={t.nines?.map((n) => n.gross)} />
            </td>
            <td className="text-base font-semibold">
              {t.thru && t.net != null ? t.net : <span className="text-faint">–</span>}
              <OutIn v={t.net != null ? t.nines?.map((n) => n.net) : undefined} />
            </td>
            <td className="text-base font-semibold text-brand">
              {t.thru && t.points != null ? t.points : <span className="text-faint">–</span>}
              <OutIn v={t.points != null ? t.nines?.map((n) => n.points) : undefined} />
            </td>
          </tr>
        ))}
      </tbody>
      {rows.some((r) => r.t.nines) && (
        <tfoot>
          <tr>
            <td colSpan={5} className="pt-1 text-right text-xs text-muted">Small figures: Out · In</td>
          </tr>
        </tfoot>
      )}
    </table>
  );
}

/** Someone joins part way round: a member found by name, or a guest. They're scored from this hole. */
function AddPlayer({ slug, groupId, hole, onAdded }: { slug: string; groupId: string; hole: number; onAdded: (c: LiveCard) => void }) {
  const [q, setQ] = useState("");
  const [found, setFound] = useState<{ id: string; name: string }[]>([]);
  const [guest, setGuest] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (q.trim().length < 2) return setFound([]);
    const t = setTimeout(() => findMembers(slug, groupId, q).then(setFound).catch(() => setFound([])), 250);
    return () => clearTimeout(t);
  }, [q, slug, groupId]);
  async function add(p: { memberId?: string; guestName?: string }) {
    setBusy(true);
    setError(null);
    const r = await addPlayer(slug, groupId, hole, p).catch(() => ({ error: "No signal. Try again in a moment." }) as { error: string; card?: LiveCard });
    setBusy(false);
    if (r.error) return setError(r.error);
    if (r.card) onAdded(r.card);
  }
  return (
    <div className="space-y-4" data-testid="add-form">
      <div className="pr-12">
        <h2 className="text-2xl font-semibold tracking-tight">Add a player</h2>
        <p className="mt-1 text-muted">They start from hole {hole}.</p>
      </div>
      <input
        className="input min-h-14 text-lg"
        placeholder="Member's name"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        autoComplete="off"
        data-testid="add-search"
      />
      {found.length > 0 && (
        <ul className="list">
          {found.map((m) => (
            <li key={m.id}>
              <button
                type="button"
                className="row min-h-14 w-full justify-between text-left text-lg font-medium active:bg-sunken"
                disabled={busy}
                onClick={() => add({ memberId: m.id })}
                data-testid="add-member"
              >
                <span className="truncate">{m.name}</span>
                <span className="shrink-0 text-2xl text-brand">+</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <input
          className="input min-h-14 min-w-0 flex-1 text-lg"
          placeholder="Or a guest's name"
          value={guest}
          onChange={(e) => setGuest(e.target.value)}
          data-testid="add-guest-name"
        />
        <button
          type="button"
          className="btn min-h-14 shrink-0 px-5 text-lg"
          disabled={busy || !guest.trim()}
          onClick={() => add({ guestName: guest })}
          data-testid="add-guest"
        >
          Add
        </button>
      </div>
      {error && <p className="text-sm text-red-700">{error}</p>}
    </div>
  );
}

/** After nine holes of an 18-hole round: one big question. */
function TurnPrompt({ busy, error, onAnswer }: { busy: boolean; error: string | null; onAnswer: (c: "on" | "nine") => void }) {
  return (
    <div className="space-y-4 pb-2" data-testid="turn-prompt">
      <h2 className="pr-12 text-3xl font-bold tracking-tight">9 holes done</h2>
      <p className="text-lg text-muted">Play on to 18, or finish with 9?</p>
      <button type="button" className="btn min-h-16 w-full text-xl" disabled={busy} onClick={() => onAnswer("on")} data-testid="turn-on">
        Play on to 18
      </button>
      <button type="button" className="btn-quiet min-h-16 w-full text-xl" disabled={busy} onClick={() => onAnswer("nine")} data-testid="turn-nine">
        Finish with 9
      </button>
      {error && <p className="text-sm text-red-700">{error}</p>}
    </div>
  );
}
