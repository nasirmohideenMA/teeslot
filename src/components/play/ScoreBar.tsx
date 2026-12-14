"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { startTransition, useActionState, useEffect, useState } from "react";
import { submitRound } from "@/lib/score-actions";
import type { TeeSet } from "@/lib/handicap";
import {
  cardComplete,
  isLastHole,
  nextInRound,
  playOrder,
  puttsFor,
  running,
  toParText,
  type Person,
  type PlayCard,
  type PlaySetup,
} from "@/lib/play";
import { Message } from "../Message";
import { useStoredCard, writeCard } from "./card-store";

/**
 * Score entry on the hole screen: a slim "Add score" bar at the bottom, and a sheet with
 * plus/minus for strokes and putts. One hand, one tap to the next hole.
 */
export default function ScoreBar({
  slug,
  memberId,
  memberName,
  hole,
  today,
  tees,
  partners,
  members,
  bookingId,
}: {
  slug: string;
  memberId: string;
  memberName: string;
  hole: number;
  today: string;
  tees: TeeSet[];
  partners: Person[];
  members: Person[];
  bookingId?: string;
}) {
  const router = useRouter();
  const { key, card, loaded, setCard } = useStoredCard(slug, memberId);
  const [open, setOpen] = useState<"hole" | "card" | "finish" | null>(null);
  const [state, action, pending] = useActionState(submitRound.bind(null, slug), undefined);

  // If sending failed, the card was not saved on the server: put it back on the phone.
  useEffect(() => {
    if (state?.error && card) writeCard(key, card);
  }, [state, card, key]);

  if (!loaded || !tees.length) return null;
  const started = card && (card.setup || Object.keys(card.scores).length > 0);
  if (!started)
    return (
      <Bar>
        <span className="text-sm text-neutral-600">Keep your score as you play</span>
        <Link href={`/${slug}/play`} className="btn py-2" data-testid="start-round">Play a round</Link>
      </Bar>
    );

  // Cards started before Play existed have no setup: treat them as 18 holes from the 1st.
  const setup: PlaySetup = card.setup ?? { tee: tees[0].id, holes: 18, nine: 1, start: 1, players: partners };
  const tee = tees.find((t) => t.id === setup.tee) ?? tees[0];
  const par = tee.par;
  const r = running(card, par);
  const mine = card.scores[hole];
  const inRound = playOrder(setup).includes(hole);
  const done = cardComplete({ ...card, setup });
  const first = memberName.split(" ")[0];

  const save = (next: PlayCard) => {
    setCard(next);
    writeCard(key, next);
  };

  return (
    <>
      <Bar>
        <button type="button" className="min-w-0 text-left" onClick={() => setOpen("card")} data-testid="running">
          <span className="block truncate text-sm font-semibold">{first}</span>
          <span className="block text-xs text-muted">
            {r.thru ? `${r.strokes} · ${toParText(r.toPar)} thru ${r.thru}` : `Hole ${hole} · par ${par[hole - 1]}`}
          </span>
        </button>
        {done ? (
          <button type="button" className="btn py-2" onClick={() => setOpen("finish")} data-testid="finish">
            Finish round
          </button>
        ) : (
          <button type="button" className="btn py-2" onClick={() => setOpen("hole")} data-testid="add-score" disabled={!inRound}>
            {mine ? `Hole ${hole}: ${mine}` : "Add score"}
          </button>
        )}
      </Bar>

      {open && (
        <Sheet onClose={() => setOpen(null)}>
          {open === "hole" && (
            <HoleEntry
              key={hole}
              hole={hole}
              par={par[hole - 1]}
              si={tee.stroke_index[hole - 1]}
              strokes={card.scores[hole]}
              putts={card.putts?.[hole]}
              last={isLastHole(setup, hole)}
              onSave={(s, p) => {
                const next: PlayCard = { ...card, setup, scores: { ...card.scores, [hole]: s }, putts: { ...(card.putts ?? {}), [hole]: p } };
                save(next);
                const n = nextInRound(setup, hole);
                if (cardComplete(next)) setOpen("finish");
                else {
                  setOpen(null);
                  const gap = playOrder(setup).find((h) => !(next.scores[h] >= 1));
                  const go = n != null && !(next.scores[n] >= 1) ? n : gap;
                  if (go) router.push(`/${slug}/course/${go}`);
                }
              }}
              onCard={() => setOpen("card")}
            />
          )}
          {open === "card" && (
            <CardView
              slug={slug}
              setup={setup}
              card={card}
              par={par}
              hole={hole}
              onDiscard={() => {
                if (confirm("Throw away this round? The scores on this phone will be lost.")) {
                  writeCard(key, null);
                  setCard(null);
                  setOpen(null);
                }
              }}
            />
          )}
          {open === "finish" && done && (
            <form
              className="space-y-3"
              data-testid="finish-form"
              onSubmit={(e) => {
                e.preventDefault();
                const data = new FormData(e.currentTarget);
                const firstHole = done.holes === 18 ? 1 : done.start;
                const putts = puttsFor(card, done.holes, done.start);
                for (let i = 0; i < done.holes; i++) {
                  data.set(`h${firstHole + i}`, String(card.scores[firstHole + i]));
                  if (putts) data.set(`p${firstHole + i}`, String(putts[i]));
                }
                // Once it's sent the card is done; if the server says something is wrong, it is put back.
                writeCard(key, null);
                startTransition(() => action(data));
              }}
            >
              <h2 className="text-lg font-semibold">Round finished</h2>
              <p>
                {done.holes === 18 ? "18 holes" : done.start === 10 ? "Back 9" : "Front 9"} · {tee.name} tees · total{" "}
                <strong>{r.strokes}</strong> ({toParText(r.toPar)})
              </p>
              <input type="hidden" name="tee" value={tee.id} />
              <input type="hidden" name="holes" value={done.holes} />
              <input type="hidden" name="start" value={done.start} />
              <input type="hidden" name="date" value={card.date} />
              <input type="hidden" name="from" value="play" />
              {(setup.bookingId ?? bookingId) && card.date === today && <input type="hidden" name="booking" value={setup.bookingId ?? bookingId} />}
              <MarkerSelect players={setup.players.length ? setup.players : partners} members={members} />
              <Message state={state} />
              <button className="btn w-full" disabled={pending}>{pending ? "Sending…" : "Send for confirmation"}</button>
              <button type="button" className="btn-quiet w-full" onClick={() => setOpen("card")}>Check the card</button>
            </form>
          )}
        </Sheet>
      )}
    </>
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
  strokes,
  putts,
  last,
  onSave,
  onCard,
}: {
  hole: number;
  par: number;
  si: number;
  strokes?: number;
  putts?: number;
  last: boolean;
  onSave: (strokes: number, putts: number) => void;
  onCard: () => void;
}) {
  const [s, setS] = useState(strokes ?? par);
  const [p, setP] = useState(putts ?? 2);
  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold">
        Hole {hole} <span className="text-sm font-normal text-muted">· Par {par} · Index {si}</span>
      </h2>
      <Stepper label="Strokes" value={s} min={1} max={20} onChange={(v) => (setS(v), setP(Math.min(p, v)))} testid="strokes" />
      <Stepper label="Putts" value={p} min={0} max={Math.min(10, s)} onChange={setP} testid="putts" />
      <button type="button" className="btn w-full text-lg" onClick={() => onSave(s, p)} data-testid="save-hole">
        {last ? "Save" : "Save · next hole"}
      </button>
      <button type="button" className="w-full text-center text-sm text-brand" onClick={onCard}>
        See the card
      </button>
    </div>
  );
}

function Stepper({ label, value, min, max, onChange, testid }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void; testid: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="font-medium">{label}</span>
      <div className="flex items-center gap-3">
        <button type="button" aria-label={`${label}: one less`} className="btn-quiet size-14 text-2xl" disabled={value <= min} onClick={() => onChange(Math.max(min, value - 1))}>
          −
        </button>
        <span className="w-10 text-center text-4xl font-semibold" data-testid={testid}>{value}</span>
        <button type="button" aria-label={`${label}: one more`} className="btn-quiet size-14 text-2xl" disabled={value >= max} onClick={() => onChange(Math.min(max, value + 1))}>
          +
        </button>
      </div>
    </div>
  );
}

function CardView({
  slug,
  setup,
  card,
  par,
  hole,
  onDiscard,
}: {
  slug: string;
  setup: PlaySetup;
  card: PlayCard;
  par: number[];
  hole: number;
  onDiscard: () => void;
}) {
  const order = playOrder(setup);
  const r = running(card, par);
  return (
    <div className="space-y-3" data-testid="card-view">
      <h2 className="text-lg font-semibold">
        Your card <span className="text-sm font-normal text-muted">· {r.thru ? `${r.strokes} (${toParText(r.toPar)}) thru ${r.thru}` : "no holes yet"}</span>
      </h2>
      <div className="grid grid-cols-9 gap-px overflow-hidden rounded-lg bg-line text-center text-sm">
        {order.map((h) => {
          const s = card.scores[h];
          return (
            <Link key={h} href={`/${slug}/course/${h}`} className={`bg-white py-1.5 ${h === hole ? "font-bold text-brand" : ""}`}>
              <span className="block text-[10px] text-muted">{h}</span>
              <span className={s && s < par[h - 1] ? "text-green-700" : ""}>{s ?? "·"}</span>
            </Link>
          );
        })}
      </div>
      {setup.players.length > 0 && <p className="text-sm text-muted">With {setup.players.map((p) => p.name).join(", ")}</p>}
      <button type="button" className="w-full text-center text-sm text-red-700" onClick={onDiscard}>
        Throw away this round
      </button>
    </div>
  );
}

function MarkerSelect({ players, members }: { players: Person[]; members: Person[] }) {
  const others = members.filter((m) => !players.some((p) => p.id === m.id));
  return (
    <div>
      <label className="label" htmlFor="marker">Partner who confirms your score</label>
      <select id="marker" name="marker" className="input" defaultValue={players[0]?.id ?? ""} required>
        <option value="">Choose…</option>
        {players.length > 0 && (
          <optgroup label="Played with you">
            {players.map((p) => (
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
  );
}
