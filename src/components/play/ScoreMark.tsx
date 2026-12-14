/**
 * One hole's score on a card, marked the way golfers read a card at a glance:
 * a circle under par (two for an eagle or better), a square over par (two for double bogey or worse), plain at par.
 */
export default function ScoreMark({ strokes, par, size = "md" }: { strokes: number; par: number; size?: "md" | "lg" }) {
  const d = par ? strokes - par : 0;
  const box = size === "lg" ? "size-8 text-base" : "size-7 text-[13px]";
  const shape =
    d <= -2
      ? "rounded-full bg-brand text-white ring-2 ring-brand ring-offset-1"
      : d === -1
        ? "rounded-full border-2 border-brand text-brand"
        : d === 1
          ? "rounded-md border border-neutral-400"
          : d >= 2
            ? "rounded-md border border-neutral-500 bg-neutral-800 text-white"
            : "";
  return <span className={`inline-flex ${box} items-center justify-center font-semibold tabular-nums ${shape}`}>{strokes}</span>;
}

/** The word for a hole's result, for the score sheet. */
export function resultName(strokes: number, par: number): string {
  if (strokes === 1) return "Hole in one";
  const d = strokes - par;
  return d <= -3 ? "Albatross" : d === -2 ? "Eagle" : d === -1 ? "Birdie" : d === 0 ? "Par" : d === 1 ? "Bogey" : d === 2 ? "Double bogey" : `+${d}`;
}
