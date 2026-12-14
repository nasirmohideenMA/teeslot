"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { saveHole } from "@/lib/tournament-actions";

export type ScoreRow = { entryId: string; name: string; hcp: number; strokes: number[] /* received per hole 1..18 */ };
type Card = (number | null)[];
type Pending = { hole: number; scores: { entryId: string; strokes: number | null }[] };

/**
 * One phone scores the whole group, hole by hole. Each saved hole is kept on the phone
 * and sent until the server has it, so a weak signal on the course loses nothing.
 */
export default function ScoreEntry({
  slug,
  compId,
  groupNo,
  rows,
  par,
  si,
  order,
  initial,
}: {
  slug: string;
  compId: string;
  groupNo: number;
  rows: ScoreRow[];
  par: number[];
  si: number[];
  order: number[]; // hole numbers in playing order
  initial: Record<string, Card>;
}) {
  const key = `teeslot-scores-${compId}-${groupNo}`;
  const [cards, setCards] = useState<Record<string, Card>>(initial);
  const [queue, setQueue] = useState<Pending[]>([]);
  const [status, setStatus] = useState<"saved" | "sending" | "waiting" | "error">("saved");
  const [error, setError] = useState<string | null>(null);
  const firstOpen = order.find((h) => rows.some((r) => initial[r.entryId]?.[h - 1] == null)) ?? order[0];
  const [hole, setHole] = useState(firstOpen);
  const [draft, setDraft] = useState<Record<string, number>>({});
  const sending = useRef(false);

  // Bring back holes saved on this phone but not yet sent (e.g. the page was closed with no signal).
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? "[]") as Pending[];
      if (saved.length) {
        setQueue(saved);
        setCards((c) => applyAll(c, saved));
      }
    } catch {}
  }, [key]);

  const flush = useCallback(async () => {
    if (sending.current) return;
    sending.current = true;
    try {
      for (;;) {
        const next = readQueue(key)[0];
        if (!next) {
          setStatus("saved");
          break;
        }
        setStatus("sending");
        let res: { ok?: true; error?: string };
        try {
          res = await saveHole(slug, compId, groupNo, next.hole, next.scores);
        } catch {
          setStatus("waiting"); // no signal: try again shortly
          break;
        }
        if (res.error) {
          setError(res.error);
          setStatus("error");
        }
        const rest = readQueue(key).slice(1);
        localStorage.setItem(key, JSON.stringify(rest));
        setQueue(rest);
      }
    } finally {
      sending.current = false;
    }
  }, [key, slug, compId, groupNo]);

  useEffect(() => {
    flush();
    const t = setInterval(flush, 5000);
    window.addEventListener("online", flush);
    return () => {
      clearInterval(t);
      window.removeEventListener("online", flush);
    };
  }, [flush]);

  const value = (id: string) => draft[id] ?? cards[id]?.[hole - 1] ?? par[hole - 1];
  const holeDone = (h: number) => rows.every((r) => cards[r.entryId]?.[h - 1] != null);
  const pos = order.indexOf(hole);

  const save = () => {
    setError(null);
    const item: Pending = { hole, scores: rows.map((r) => ({ entryId: r.entryId, strokes: value(r.entryId) })) };
    const q = [...readQueue(key).filter((p) => p.hole !== hole), item];
    localStorage.setItem(key, JSON.stringify(q));
    setQueue(q);
    setCards((c) => applyAll(c, [item]));
    setDraft({});
    if (pos < order.length - 1) setHole(order[pos + 1]);
    flush();
  };

  const go = (h: number) => {
    setDraft({});
    setHole(h);
  };

  return (
    <div className="space-y-3">
      <div className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1">
        {order.map((h) => (
          <button
            key={h}
            type="button"
            onClick={() => go(h)}
            className={`h-9 min-w-9 rounded-md text-sm font-medium ${h === hole ? "bg-brand text-white" : holeDone(h) ? "bg-green-100 text-green-900" : "border border-neutral-300 bg-white"}`}
            aria-label={`Hole ${h}`}
          >
            {h}
          </button>
        ))}
      </div>

      <div className="card p-4">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="text-2xl font-semibold">Hole {hole}</h2>
          <span className="text-neutral-600">
            Par {par[hole - 1]} · Stroke index {si[hole - 1]}
          </span>
        </div>
        <ul className="space-y-3">
          {rows.map((r) => {
            const v = value(r.entryId);
            const got = r.strokes[hole - 1];
            return (
              <li key={r.entryId} className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate font-medium">{r.name}</div>
                  <div className="text-xs text-neutral-500">
                    {got > 0 ? `Gets ${got} stroke${got > 1 ? "s" : ""} here` : got < 0 ? "Gives a stroke here" : "No stroke here"} · Total {total(cards[r.entryId])}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    aria-label={`One less for ${r.name}`}
                    className="h-14 w-14 rounded-xl border border-neutral-300 bg-white text-3xl leading-none"
                    onClick={() => setDraft({ ...draft, [r.entryId]: Math.max(1, v - 1) })}
                  >
                    −
                  </button>
                  <span className="w-10 text-center text-3xl font-semibold tabular-nums" aria-label={`${r.name} strokes`}>
                    {v}
                  </span>
                  <button
                    type="button"
                    aria-label={`One more for ${r.name}`}
                    className="h-14 w-14 rounded-xl border border-neutral-300 bg-white text-3xl leading-none"
                    onClick={() => setDraft({ ...draft, [r.entryId]: Math.min(20, v + 1) })}
                  >
                    +
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
        <button type="button" className="btn mt-4 w-full py-4 text-lg" onClick={save}>
          Save hole {hole}
          {pos < order.length - 1 ? " and go to the next" : ""}
        </button>
        <div className="mt-2 flex justify-between text-sm">
          <button type="button" className="text-neutral-600 disabled:opacity-30" disabled={pos === 0} onClick={() => go(order[pos - 1])}>
            {pos > 0 && `‹ Hole ${order[pos - 1]}`}
          </button>
          <button type="button" className="text-neutral-600 disabled:opacity-30" disabled={pos === order.length - 1} onClick={() => go(order[pos + 1])}>
            {pos < order.length - 1 && `Hole ${order[pos + 1]} ›`}
          </button>
        </div>
      </div>

      <p
        role="status"
        className={`rounded-lg p-2 text-center text-sm ${status === "waiting" ? "bg-amber-50 text-amber-800" : status === "error" ? "bg-red-50 text-red-700" : "bg-green-50 text-green-800"}`}
      >
        {status === "saved" && "All scores sent."}
        {status === "sending" && "Sending…"}
        {status === "waiting" &&
          `No signal: ${queue.length} hole${queue.length === 1 ? "" : "s"} saved on this phone. They will send by themselves when the signal is back.`}
        {status === "error" && (error ?? "Something went wrong.")}
      </p>

      <ScoreTable rows={rows} cards={cards} par={par} />
    </div>
  );
}

function readQueue(key: string): Pending[] {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "[]");
  } catch {
    return [];
  }
}

function applyAll(cards: Record<string, Card>, items: Pending[]) {
  const out = { ...cards };
  for (const it of items)
    for (const s of it.scores) {
      const c = [...(out[s.entryId] ?? Array(18).fill(null))];
      c[it.hole - 1] = s.strokes;
      out[s.entryId] = c;
    }
  return out;
}

function total(card: Card | undefined) {
  const played = (card ?? []).filter((x): x is number => x != null);
  return played.length ? `${played.reduce((a, b) => a + b, 0)} after ${played.length}` : "–";
}

function ScoreTable({ rows, cards, par }: { rows: ScoreRow[]; cards: Record<string, Card>; par: number[] }) {
  const halves = [
    [0, 9],
    [9, 18],
  ];
  return (
    <div className="card overflow-x-auto p-2">
      {halves.map(([a, b]) => (
        <table key={a} className="mb-2 w-full min-w-[22rem] text-center text-xs tabular-nums">
          <thead>
            <tr className="text-neutral-500">
              <th className="px-1 text-left font-medium">Hole</th>
              {par.slice(a, b).map((_, i) => (
                <th key={i} className="px-1 font-medium">{a + i + 1}</th>
              ))}
              <th className="px-1 font-medium">{a ? "In" : "Out"}</th>
              {a > 0 && <th className="px-1 font-medium">Tot</th>}
            </tr>
            <tr className="text-neutral-400">
              <td className="px-1 text-left">Par</td>
              {par.slice(a, b).map((p, i) => (
                <td key={i}>{p}</td>
              ))}
              <td>{par.slice(a, b).reduce((x, y) => x + y, 0)}</td>
              {a > 0 && <td>{par.reduce((x, y) => x + y, 0)}</td>}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const c = cards[r.entryId] ?? [];
              const part = c.slice(a, b);
              return (
                <tr key={r.entryId} className="border-t border-neutral-100">
                  <td className="max-w-[5rem] truncate px-1 text-left">{r.name.split(" ")[0]}</td>
                  {Array.from({ length: 9 }, (_, i) => (
                    <td key={i} className={part[i] != null && part[i]! < par[a + i] ? "font-semibold text-red-700" : ""}>{part[i] ?? ""}</td>
                  ))}
                  <td className="font-medium">{part.some((x) => x != null) ? part.reduce<number>((x, y) => x + (y ?? 0), 0) : ""}</td>
                  {a > 0 && <td className="font-semibold">{c.some((x) => x != null) ? c.reduce<number>((x, y) => x + (y ?? 0), 0) : ""}</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      ))}
    </div>
  );
}
