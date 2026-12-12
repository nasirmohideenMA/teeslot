"use client";

import { startTransition, useActionState, useState } from "react";
import { submitRound } from "@/lib/score-actions";
import type { TeeSet } from "@/lib/handicap";
import { Message } from "../Message";

type Person = { id: string; name: string };

export default function ScoreForm({
  slug,
  tees,
  partners,
  members,
  date,
  today,
  bookingId,
}: {
  slug: string;
  tees: TeeSet[];
  partners: Person[];
  members: Person[];
  date: string;
  today: string;
  bookingId?: string;
}) {
  const [state, action, pending] = useActionState(submitRound.bind(null, slug), undefined);
  const [teeId, setTeeId] = useState(tees[0]?.id ?? "");
  const [mode, setMode] = useState<"18" | "front" | "back">("18");
  const [scores, setScores] = useState<Record<number, string>>({});
  const tee = tees.find((t) => t.id === teeId) ?? tees[0];
  const holes = mode === "18" ? 18 : 9;
  const first = mode === "back" ? 9 : 0;
  const list = Array.from({ length: holes }, (_, i) => first + i);
  const total = list.reduce((n, h) => n + (Number(scores[h]) || 0), 0);
  const par = list.reduce((n, h) => n + tee.par[h], 0);
  const filled = list.filter((h) => Number(scores[h]) > 0).length;
  const others = members.filter((m) => !partners.some((p) => p.id === m.id));

  return (
    <form
      onSubmit={(e) => {
        // Keep what was typed if the server says something needs fixing (a plain form action clears it).
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
      className="mt-4 space-y-4">
      {bookingId && <input type="hidden" name="booking" value={bookingId} />}
      <input type="hidden" name="holes" value={holes} />
      <input type="hidden" name="start" value={mode === "back" ? 10 : 1} />
      <div className="card grid grid-cols-2 gap-3 p-4">
        <div>
          <label className="label" htmlFor="date">Played on</label>
          <input id="date" name="date" type="date" className="input" defaultValue={date} max={today} required />
        </div>
        <div>
          <label className="label" htmlFor="tee">Tees</label>
          <select id="tee" name="tee" className="input" value={teeId} onChange={(e) => setTeeId(e.target.value)}>
            {tees.map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
        </div>
        <div className="col-span-2">
          <span className="label">Holes played</span>
          <div className="flex gap-2">
            {(
              [
                ["18", "18 holes"],
                ["front", "Front 9"],
                ["back", "Back 9"],
              ] as const
            ).map(([v, l]) => (
              <button
                type="button"
                key={v}
                onClick={() => setMode(v)}
                className={`flex-1 rounded-lg border px-3 py-2 text-sm ${mode === v ? "border-brand bg-brand text-white" : "border-neutral-300"}`}
              >
                {l}
              </button>
            ))}
          </div>
        </div>
        <div className="col-span-2">
          <label className="label" htmlFor="marker">Partner who will confirm your score</label>
          <select id="marker" name="marker" className="input" defaultValue={partners[0]?.id ?? ""} required>
            <option value="">Choose…</option>
            {partners.length > 0 && (
              <optgroup label="Played with you">
                {partners.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </optgroup>
            )}
            <optgroup label="All members">
              {others.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </optgroup>
          </select>
        </div>
      </div>

      <div className="card p-4">
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {list.map((h) => (
            <label key={h} className="rounded-lg border border-neutral-200 p-2 text-center">
              <span className="block text-xs text-neutral-500">
                Hole {h + 1} · par {tee.par[h]}
              </span>
              <input
                name={`h${h + 1}`}
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={2}
                aria-label={`Hole ${h + 1}`}
                className="mt-1 w-full rounded-md border border-neutral-300 py-1.5 text-center text-lg"
                value={scores[h] ?? ""}
                onChange={(e) => setScores({ ...scores, [h]: e.target.value.replace(/\D/g, "") })}
              />
            </label>
          ))}
        </div>
        <p className="mt-3 text-sm">
          Total <strong>{total || "–"}</strong>
          {filled === holes && (
            <span className="text-neutral-500"> ({total - par === 0 ? "level par" : total > par ? `+${total - par}` : total - par})</span>
          )}
          <span className="text-neutral-500"> · {filled} of {holes} holes</span>
        </p>
      </div>
      <Message state={state} />
      <button className="btn w-full" disabled={pending}>{pending ? "Saving…" : "Send for confirmation"}</button>
    </form>
  );
}
