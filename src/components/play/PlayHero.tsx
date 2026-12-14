import Link from "next/link";
import { toParText } from "@/lib/play";

/** My golf: one big Play button, or "Carry on" when the member's group has a round under way. */
export default function PlayHero({
  slug,
  active,
}: {
  slug: string;
  active: { next: number; thru: number; strokes: number; toPar: number | null } | null;
}) {
  if (active)
    return (
      <Link href={`/${slug}/course/${active.next}`} className="flex items-center justify-between gap-3 rounded-2xl bg-brand p-4 text-white shadow-sm" data-testid="play-hero">
        <span>
          <span className="block text-lg font-semibold">Carry on playing</span>
          <span className="text-sm text-white/80">
            Hole {active.next}
            {active.thru > 0 ? ` · you're ${toParText(active.toPar)} after ${active.thru}` : ""}
          </span>
        </span>
        <span className="flex size-12 items-center justify-center rounded-full bg-white text-2xl text-brand">›</span>
      </Link>
    );
  return (
    <Link href={`/${slug}/play`} className="flex items-center justify-between gap-3 rounded-2xl bg-brand p-4 text-white shadow-sm" data-testid="play-hero">
      <span>
        <span className="block text-lg font-semibold">Play a round</span>
        <span className="text-sm text-white/80">Hole maps, distances and your group&apos;s scores</span>
      </span>
      <span className="flex size-12 items-center justify-center rounded-full bg-white text-brand" aria-hidden>
        <svg viewBox="0 0 24 24" className="ml-0.5 size-6 fill-current"><path d="M8 5.5v13l10.5-6.5z" /></svg>
      </span>
    </Link>
  );
}
