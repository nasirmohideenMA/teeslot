"use client";

import { useState, useTransition } from "react";
import { defaultBag, type BagClub } from "@/lib/course";
import { saveBag } from "@/lib/course-actions";
import { clearShots } from "@/lib/shot-actions";
import { MIN_SHOTS, type ShotStat } from "@/lib/shots";
import type { FormState } from "@/lib/actions";
import { Message } from "../Message";

export default function BagForm({ slug, initial, shots = [] }: { slug: string; initial: BagClub[]; shots?: ShotStat[] }) {
  const [bag, setBag] = useState(initial);
  const [msg, setMsg] = useState<FormState>(undefined);
  const [saving, start] = useTransition();
  const [seven, setSeven] = useState("");
  const set = (i: number, c: Partial<BagClub>) => {
    setBag((b) => b.map((x, j) => (j === i ? { ...x, ...c } : x)));
    setMsg(undefined);
  };
  const count = bag.filter((c) => c.inBag).length;
  const [stats, setStats] = useState(shots);
  const stat = new Map(stats.map((x) => [x.club, x]));
  // Only clubs with enough marked shots, and only where they differ from what the player typed.
  const usable = stats.filter((x) => x.shots >= MIN_SHOTS && bag.some((c) => c.name === x.club && c.inBag && c.yards !== x.yards));

  return (
    <div className="mt-4 space-y-4">
      <ul className="card divide-y divide-neutral-100" data-testid="bag">
        {bag.map((c, i) => (
          <li key={c.name} className={`flex items-center gap-3 px-3 py-2 ${c.inBag ? "" : "opacity-50"}`}>
            <input
              type="checkbox"
              className="h-5 w-5 accent-[var(--brand)]"
              checked={c.inBag}
              onChange={(e) => set(i, { inBag: e.target.checked })}
              aria-label={`${c.name} in my bag`}
            />
            <span className="min-w-0 flex-1 whitespace-nowrap">
              {c.name}
              {stat.get(c.name) && (
                <span className="block text-xs text-neutral-500" data-testid={`shots-${c.name}`}>
                  Your shots: {stat.get(c.name)!.yards} yd ({stat.get(c.name)!.shots})
                </span>
              )}
            </span>
            <input
              type="number"
              inputMode="numeric"
              className="input flex-none py-1 text-right"
              style={{ width: "5rem" }}
              value={c.yards}
              min={10}
              max={400}
              disabled={!c.inBag}
              onChange={(e) => set(i, { yards: Math.round(Number(e.target.value)) || 0 })}
              aria-label={`${c.name} yards`}
            />
            <span className="w-5 text-sm text-neutral-500">yd</span>
            <button
              type="button"
              aria-pressed={c.fav}
              aria-label={`${c.name} is a favourite`}
              disabled={!c.inBag}
              onClick={() => set(i, { fav: !c.fav })}
              className={`text-xl leading-none ${c.fav ? "text-amber-500" : "text-neutral-300"}`}
            >
              ★
            </button>
          </li>
        ))}
      </ul>
      <p className="text-xs text-neutral-500">
        {count} clubs ticked, plus your putter. ★ = favourite: picked when it is within a few yards. Distances are how far the ball carries.
      </p>
      {count > 13 && <p className="text-xs text-amber-700">The rules allow 14 clubs including the putter.</p>}
      {usable.length > 0 && (
        <button
          type="button"
          className="btn-quiet w-full"
          data-testid="use-shots"
          onClick={() => {
            setBag((b) => b.map((c) => {
              const x = usable.find((u) => u.club === c.name);
              return x ? { ...c, yards: x.yards } : c;
            }));
            setMsg({ ok: "Filled in from your shots. Press Save to keep them." });
          }}
        >
          Use my shot distances ({usable.length} {usable.length === 1 ? "club" : "clubs"})
        </button>
      )}
      <Message state={msg} />
      <button
        type="button"
        className="btn w-full"
        disabled={saving}
        onClick={() => start(async () => setMsg(await saveBag(slug, bag)))}
      >
        {saving ? "Saving…" : "Save my bag"}
      </button>
      <details className="text-sm">
        <summary className="cursor-pointer text-neutral-600">Don&apos;t know your distances?</summary>
        <div className="mt-2 flex items-center gap-2">
          <span>My 7 iron goes</span>
          <input className="input flex-none py-1 text-right" style={{ width: "5rem" }} inputMode="numeric" value={seven} onChange={(e) => setSeven(e.target.value)} aria-label="7 iron yards" />
          <span>yd</span>
          <button
            type="button"
            className="btn-quiet"
            onClick={() => {
              const n = Number(seven);
              if (n >= 60 && n <= 250) setBag((b) => defaultBag(n).map((d, i) => ({ ...d, inBag: b[i].inBag, fav: b[i].fav })));
            }}
          >
            Fill in the rest
          </button>
        </div>
      </details>
      {stats.length > 0 && (
        <p className="text-xs text-neutral-500">
          &quot;Your shots&quot; come from balls you marked on the course, roll included.{" "}
          <button
            type="button"
            className="underline"
            onClick={() => {
              if (!confirm("Forget all your marked shots?")) return;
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
