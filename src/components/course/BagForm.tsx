"use client";

import { useState, useTransition } from "react";
import { bagCount, CLUB_LIST, defaultBag, MAX_CLUBS, type BagClub, type ClubKind } from "@/lib/course";
import { saveBag } from "@/lib/course-actions";
import { clearShots } from "@/lib/shot-actions";
import { MIN_SHOTS, type ShotStat } from "@/lib/shots";
import type { FormState } from "@/lib/actions";
import { Message } from "../Message";
import { NumberInput } from "../ui/NumberInput";

export default function BagForm({ slug, initial, shots = [] }: { slug: string; initial: BagClub[]; shots?: ShotStat[] }) {
  const [bag, setBag] = useState(initial);
  const [msg, setMsg] = useState<FormState>(undefined);
  const [full, setFull] = useState(false);
  const [saving, start] = useTransition();
  const [seven, setSeven] = useState("");
  const count = bagCount(bag);
  const set = (name: string, c: Partial<BagClub>) => {
    // A 15th club is refused: the rules allow 14, putter included.
    if (c.inBag && count >= MAX_CLUBS) return setFull(true);
    setFull(false);
    setBag((b) => b.map((x) => (x.name === name ? { ...x, ...c } : x)));
    setMsg(undefined);
  };
  const [stats, setStats] = useState(shots);
  const stat = new Map(stats.map((x) => [x.club, x]));
  // "Use": the measured average becomes the club's distance, saved at once. Nothing changes until the player taps it.
  const use = (name: string, yards: number) => {
    const next = bag.map((c) => (c.name === name ? { ...c, yards } : c));
    setBag(next);
    start(async () => {
      const r = await saveBag(slug, next);
      setMsg(r?.error ? r : { ok: `${name} set to ${yards} yd.` });
    });
  };
  const carried = bag.filter((c) => c.inBag);
  const kindOf = new Map(CLUB_LIST.map((c) => [c.name, c.kind]));
  const noteOf = new Map(CLUB_LIST.map((c) => [c.name, c.note]));
  const others = KINDS.map((k) => [k, bag.filter((c) => !c.inBag && kindOf.get(c.name) === k)] as const).filter(([, l]) => l.length);

  return (
    <div className="mt-5 space-y-4">
      <div className="flex items-baseline justify-between px-1">
        <h2 className="section-title !m-0">In my bag</h2>
        <span className={`num text-sm font-semibold ${count > MAX_CLUBS ? "text-red-700" : count === MAX_CLUBS ? "text-brand" : "text-muted"}`} data-testid="bag-count">
          {count} of {MAX_CLUBS} clubs
        </span>
      </div>
      {count > MAX_CLUBS && (
        <p className="note-error">The rules allow {MAX_CLUBS} clubs, putter included. Take out {count - MAX_CLUBS} to save.</p>
      )}
      {carried.length > 0 ? (
        <ul className="list" data-testid="bag">
          {carried.map((c) => {
            const putter = c.name === "Putter";
            return (
              <li key={c.name} className="px-3 py-2">
                <div className="flex min-h-10 items-center gap-3">
                <input
                  type="checkbox"
                  className="size-5 shrink-0 accent-[var(--brand)]"
                  checked
                  onChange={() => set(c.name, { inBag: false })}
                  aria-label={`${c.name} in my bag`}
                />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium leading-tight">{c.name}</span>
                  {noteOf.get(c.name) && <span className="block text-xs text-muted">{noteOf.get(c.name)}</span>}
                </span>
                {putter ? (
                  <span className="pr-1 text-sm text-faint">No distance</span>
                ) : (
                  <>
                    <NumberInput
                      className="input num w-20 flex-none py-1 text-right"
                      value={c.yards}
                      min={10}
                      max={400}
                      onChange={(n) => set(c.name, { yards: Math.round(n) })}
                      aria-label={`${c.name} yards`}
                    />
                    <span className="w-5 text-sm text-muted">yd</span>
                    <button
                      type="button"
                      aria-pressed={c.fav}
                      aria-label={`${c.name} is a favourite`}
                      onClick={() => set(c.name, { fav: !c.fav })}
                      className={`flex size-9 items-center justify-center text-xl leading-none ${c.fav ? "text-amber-500" : "text-line-strong"}`}
                    >
                      ★
                    </button>
                  </>
                )}
                </div>
                {!putter && stat.get(c.name) && <Measured s={stat.get(c.name)!} set={c.yards} onUse={() => use(c.name, stat.get(c.name)!.yards)} busy={saving} />}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="empty">Tick the clubs you carry from the list below.</p>
      )}
      {full && (
        <p className="note-warn" role="alert" data-testid="bag-full">
          Your bag is full: the rules allow {MAX_CLUBS} clubs, putter included. Untick one to add another.
        </p>
      )}
      <p className="px-1 text-xs text-muted">★ = favourite: picked when it is within a few yards. Distances are how far the ball carries.</p>

      <button
        type="button"
        className="btn w-full"
        disabled={saving || count > MAX_CLUBS}
        onClick={() => start(async () => setMsg(await saveBag(slug, bag)))}
      >
        {saving ? "Saving…" : "Save my bag"}
      </button>
      <Message state={msg} />

      {others.length > 0 && (
        <section data-testid="other-clubs">
          <h2 className="section-title">Other clubs</h2>
          <div className="list">
            {others.map(([kind, list]) => (
              <div key={kind}>
                <p className="eyebrow bg-canvas/60 px-4 pt-3 pb-1.5 text-muted">{kind}</p>
                {list.map((c) => (
                  <label key={c.name} className="flex min-h-12 cursor-pointer items-center gap-3 border-t border-line/60 px-3 py-2 first-of-type:border-0">
                    <input
                      type="checkbox"
                      className="size-5 shrink-0 accent-[var(--brand)]"
                      checked={false}
                      onChange={() => set(c.name, { inBag: true })}
                      aria-label={`${c.name} in my bag`}
                    />
                    <span className="min-w-0 flex-1 truncate text-ink-soft">
                      {c.name}
                      {noteOf.get(c.name) && <span className="ml-1.5 text-xs text-muted">{noteOf.get(c.name)}</span>}
                    </span>
                    {c.name !== "Putter" && <span className="num text-sm text-faint">{c.yards} yd</span>}
                  </label>
                ))}
              </div>
            ))}
          </div>
        </section>
      )}
      <details className="text-sm">
        <summary className="cursor-pointer text-muted">Don&apos;t know your distances?</summary>
        <div className="mt-2 flex items-center gap-2">
          <span>My 7 iron goes</span>
          <input className="input flex-none py-1 text-right" style={{ width: "5rem" }} inputMode="numeric" pattern="[0-9]*" value={seven} onChange={(e) => setSeven(e.target.value.replace(/\D/g, ""))} aria-label="7 iron yards" />
          <span>yd</span>
          <button
            type="button"
            className="btn-quiet"
            onClick={() => {
              const n = Number(seven);
              if (n >= 60 && n <= 250) {
                const fresh = new Map(defaultBag(n).map((d) => [d.name, d.yards]));
                setBag((b) => b.map((c) => ({ ...c, yards: fresh.get(c.name) ?? c.yards })));
              }
            }}
          >
            Fill in the rest
          </button>
        </div>
      </details>
      {stats.length > 0 && (
        <p className="text-xs text-neutral-500">
          &quot;Measured&quot; is your average from Measure shot on the course, roll included. Odd shots, far shorter or longer than usual, are left out.{" "}
          <button
            type="button"
            className="underline"
            onClick={() => {
              if (!confirm("Forget all your measured shots?")) return;
              setStats([]);
              clearShots(slug).catch(() => {});
            }}
          >
            Clear
          </button>
        </p>
      )}
    </div>
  );
}

/** Under a club: its measured average and how many shots, with Use; or how many more shots it needs. */
function Measured({ s, set, onUse, busy }: { s: ShotStat; set: number; onUse: () => void; busy: boolean }) {
  if (s.shots < MIN_SHOTS) {
    const more = MIN_SHOTS - s.shots;
    return (
      <p className="mt-1 pl-8 text-sm text-muted" data-testid={`shots-${s.club}`}>
        Measured: {more} more {more === 1 ? "shot" : "shots"} needed
      </p>
    );
  }
  return (
    <div className="mt-1 flex items-center justify-between gap-2 pl-8" data-testid={`shots-${s.club}`}>
      <span className="text-sm text-muted">
        Measured <strong className="num text-base text-ink">{s.yards} yd</strong> · {s.shots} shots
      </span>
      {s.yards !== set ? (
        <button type="button" className="btn-quiet btn-sm min-h-10 px-4 font-semibold" disabled={busy} onClick={onUse} data-testid={`use-${s.club}`}>
          Use
        </button>
      ) : (
        <span className="text-sm font-medium text-brand">In use</span>
      )}
    </div>
  );
}

const KINDS: ClubKind[] = ["Woods", "Hybrids", "Irons", "Wedges", "Putter"];
