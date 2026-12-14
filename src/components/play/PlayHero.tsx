"use client";

import Link from "next/link";
import { playOrder, running, toParText } from "@/lib/play";
import { useStoredCard } from "./card-store";

/** My golf: one big Play button, or "Carry on" when a round is under way on this phone. */
export default function PlayHero({ slug, memberId, par }: { slug: string; memberId: string; par: number[] | null }) {
  const { card } = useStoredCard(slug, memberId);
  const inPlay = card && (card.setup || Object.keys(card.scores).length > 0);
  if (inPlay) {
    const r = running(card, par);
    const order = card.setup ? playOrder(card.setup) : Array.from({ length: 18 }, (_, i) => i + 1);
    const next = order.find((h) => !(card.scores[h] >= 1)) ?? order[order.length - 1];
    return (
      <Link href={`/${slug}/course/${next}`} className="flex items-center justify-between gap-3 rounded-2xl bg-brand p-4 text-white shadow-sm" data-testid="play-hero">
        <span>
          <span className="block text-lg font-semibold">Carry on playing</span>
          <span className="text-sm text-white/80">
            Hole {next}
            {r.thru > 0 ? ` · ${r.strokes} (${toParText(r.toPar)}) after ${r.thru}` : ""}
          </span>
        </span>
        <span className="flex size-12 items-center justify-center rounded-full bg-white text-2xl text-brand">›</span>
      </Link>
    );
  }
  return (
    <Link href={`/${slug}/play`} className="flex items-center justify-between gap-3 rounded-2xl bg-brand p-4 text-white shadow-sm" data-testid="play-hero">
      <span>
        <span className="block text-lg font-semibold">Play a round</span>
        <span className="text-sm text-white/80">Hole maps, distances and your score</span>
      </span>
      <span className="flex size-12 items-center justify-center rounded-full bg-white text-brand" aria-hidden>
        <svg viewBox="0 0 24 24" className="ml-0.5 size-6 fill-current"><path d="M8 5.5v13l10.5-6.5z" /></svg>
      </span>
    </Link>
  );
}
