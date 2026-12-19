"use client";

import { useEffect, useRef } from "react";
import type { LiveCard, LivePlayer } from "@/lib/play-data";
import { holesFor, toParText } from "@/lib/play";
import { strokesOnHole } from "@/lib/handicap";
import { stablefordPoints } from "@/lib/tournament";
import ScoreMark from "./ScoreMark";

/**
 * The on-course card as a list (Nasir, 19 Dec 2026): one hole per line in the order played, big numbers,
 * one column per player. Score against par big at the top, running totals fixed at the bottom, a line after each nine.
 * A dot beside the score where the player gets a shot. Opens on the current hole; tapping a line scores that hole.
 */
export default function CardList({
  card,
  par,
  si,
  hcpOf,
  hole,
  memberId,
  onEnter,
}: {
  card: LiveCard;
  par: number[];
  si: number[];
  hcpOf: (p: LivePlayer) => number | null;
  hole: number;
  memberId: string;
  /** Score this hole for the group. */
  onEnter?: (hole: number) => void;
}) {
  const current = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    current.current?.scrollIntoView({ block: "center" });
  }, []);

  const players = card.players;
  const cols = `3.25rem repeat(${Math.max(1, players.length)}, minmax(0, 1fr))`;
  const small = players.length > 4;
  const name = (p: LivePlayer) => (p.memberId === memberId ? "You" : p.guest ? p.name : p.name.split(" ")[0]);
  const strokesAt = (p: LivePlayer, h: number) => {
    const s = p.holes[h];
    return s?.state === "ok" ? s.strokes : null;
  };
  const shots = (p: LivePlayer, h: number) => {
    const hc = hcpOf(p);
    return hc == null ? 0 : strokesOnHole(hc, si[h - 1]);
  };
  const points = (p: LivePlayer, h: number) => {
    const s = strokesAt(p, h);
    return s == null || hcpOf(p) == null ? null : stablefordPoints(s, par[h - 1], shots(p, h));
  };
  const sum = (p: LivePlayer, hs: number[]) => {
    let gross = 0;
    let pts = 0;
    let toPar = 0;
    let n = 0;
    for (const h of hs) {
      const s = strokesAt(p, h);
      if (s == null) continue;
      gross += s;
      toPar += s - par[h - 1];
      pts += points(p, h) ?? 0;
      n++;
    }
    return { gross, pts, toPar, n, hasPts: hcpOf(p) != null };
  };
  const nines = card.order.length > 9 ? [card.order.slice(0, 9), card.order.slice(9)] : [card.order];
  const nineName = (hs: number[], i: number) => {
    const sorted = [...hs].sort((a, b) => a - b);
    if (hs.length === 9 && sorted[0] === 1 && sorted[8] === 9) return "Out";
    if (hs.length === 9 && sorted[0] === 10 && sorted[8] === 18) return "In";
    return i === 0 ? "1st 9" : "2nd 9";
  };

  return (
    <div data-testid="card-list">
      {/* Top: each player's score against par, big. Stays in view while the list scrolls. */}
      <div className="sticky -top-3 z-10 -mx-5 border-b border-line bg-white px-5 pt-3 pb-2">
        <h2 className="flex h-10 items-center pr-12 text-xl font-semibold tracking-tight">Scorecard</h2>
        <div className="grid items-end gap-1" style={{ gridTemplateColumns: cols }}>
          <span />
          {players.map((p) => {
            const t = sum(p, card.order);
            return (
              <div key={p.id} className="min-w-0 text-center" data-testid="card-topar">
                <div className="truncate text-[13px] font-semibold text-muted">{name(p)}</div>
                <div
                  className={`${small ? "text-3xl" : "text-4xl"} leading-tight font-bold tabular-nums ${t.n && t.toPar < 0 ? "text-brand" : t.n && t.toPar > 0 ? "text-red-700" : "text-ink"}`}
                >
                  {t.n ? toParText(t.toPar) : "–"}
                </div>
                <div className="text-xs text-muted">{t.n ? `thru ${t.n}` : "\u00a0"}</div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="-mx-5">
        {nines.map((nine, i) => (
          <div key={i}>
            {nine.map((h) => {
              const here = h === hole;
              return (
                <button
                  key={h}
                  ref={here ? current : undefined}
                  type="button"
                  onClick={() => onEnter?.(h)}
                  className={`grid w-full items-center gap-1 border-b border-line px-5 py-2 text-left ${here ? "bg-brand-soft shadow-[inset_4px_0_0_var(--color-brand)]" : "active:bg-sunken"}`}
                  style={{ gridTemplateColumns: cols }}
                  data-testid={`card-line-${h}`}
                  aria-current={here ? "true" : undefined}
                >
                  <span className="leading-none">
                    <span className="block text-2xl font-bold tabular-nums">{h}</span>
                    <span className="mt-1 block text-xs text-muted">Par {par[h - 1]}</span>
                  </span>
                  {players.map((p) => {
                    const s = p.holes[h];
                    const playing = holesFor(card.order, p.fromHole, p.toHole).includes(h);
                    const got = shots(p, h);
                    const pts = points(p, h);
                    return (
                      <span key={p.id} className="flex min-w-0 flex-col items-center">
                        <span className="relative inline-flex items-center">
                          {s?.state === "ok" ? (
                            <ScoreMark strokes={s.strokes} par={par[h - 1]} size={small ? "lg" : "xl"} />
                          ) : s?.state === "flagged" ? (
                            <span className="inline-flex size-11 items-center justify-center rounded-lg bg-amber-400 text-2xl font-bold text-amber-950">!</span>
                          ) : (
                            <span className={`inline-flex size-11 items-center justify-center text-2xl ${playing ? "text-neutral-300" : "text-transparent"}`}>–</span>
                          )}
                          {got > 0 && playing && (
                            <span className="absolute -top-0.5 -right-2.5 flex flex-col gap-0.5" aria-label={got === 1 ? "gets a shot" : `gets ${got} shots`} data-testid="shot-dot">
                              {Array.from({ length: Math.min(got, 2) }, (_, k) => (
                                <span key={k} className="size-2 rounded-full bg-ink" />
                              ))}
                            </span>
                          )}
                        </span>
                        <span className="mt-1 h-4 text-xs leading-4 text-muted tabular-nums">{pts != null ? `${pts} pt${pts === 1 ? "" : "s"}` : ""}</span>
                      </span>
                    );
                  })}
                </button>
              );
            })}
            {nine.length === 9 && (
              <div className="grid items-center gap-1 border-b-2 border-line-strong bg-sunken/70 px-5 py-2" style={{ gridTemplateColumns: cols }} data-testid="card-nine">
                <span className="text-base font-bold">{nineName(nine, i)}</span>
                {players.map((p) => {
                  const t = sum(p, nine);
                  return (
                    <span key={p.id} className="text-center leading-tight">
                      <span className="block text-xl font-bold tabular-nums">{t.n ? t.gross : "–"}</span>
                      <span className="block text-xs text-muted tabular-nums">{t.n && t.hasPts ? `${t.pts} pts` : ""}</span>
                    </span>
                  );
                })}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Running totals, fixed at the bottom of the sheet. */}
      <div
        className="sticky z-10 -mx-5 border-t-2 border-ink/80 bg-white px-5 pt-2"
        style={{ bottom: "calc(-1.25rem - env(safe-area-inset-bottom))", paddingBottom: "calc(1.75rem + env(safe-area-inset-bottom))" }}
        data-testid="card-totals-bar"
      >
        <div className="grid items-center gap-1" style={{ gridTemplateColumns: cols }}>
          <span className="text-sm font-semibold text-muted">Total</span>
          {players.map((p) => {
            const t = sum(p, card.order);
            return (
              <span key={p.id} className="text-center leading-tight">
                <span className="block text-2xl font-bold tabular-nums">{t.n ? t.gross : "–"}</span>
                <span className="block text-xs font-medium text-brand tabular-nums">{t.n && t.hasPts ? `${t.pts} pts` : "\u00a0"}</span>
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
}
