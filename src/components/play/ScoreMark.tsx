/**
 * One hole's score on a card, marked the way golfers read a card at a glance.
 * Usual marks: a circle under par (filled for an eagle or better), a square over par (filled for double bogey or worse), plain at par.
 * A club can choose its own card's marks (clubs.card_marks = 'club', e.g. Pilikula): a circle for par, a triangle for a birdie
 * (filled for an eagle or better); squares over par as usual. The choice is set on the club's layout (data-marks), so
 * every card on every screen follows it without passing it down.
 */
export default function ScoreMark({ strokes, par, size = "md" }: { strokes: number; par: number; size?: "md" | "lg" | "xl" }) {
  const d = par ? strokes - par : 0;
  const kind = !par ? "none" : d <= -2 ? "eagle" : d === -1 ? "birdie" : d === 0 ? "par" : d === 1 ? "bogey" : "double";
  const box = size === "xl" ? "mark-xl size-11 text-[1.75rem] font-bold" : size === "lg" ? "size-8 text-base" : "size-7 text-[13px]";
  return (
    <span className={`score-mark relative inline-flex ${box} items-center justify-center font-semibold tabular-nums`} data-kind={kind}>
      {(kind === "birdie" || kind === "eagle") && (
        <svg viewBox="0 0 32 32" className="score-tri pointer-events-none absolute -inset-1 hidden" aria-hidden>
          <path d="M16 2.5 L30 28.5 H2 Z" strokeWidth="2" strokeLinejoin="round" />
        </svg>
      )}
      <span className="relative">{strokes}</span>
    </span>
  );
}

/** The word for a hole's result, for the score sheet. */
export function resultName(strokes: number, par: number): string {
  if (strokes === 1) return "Hole in one";
  const d = strokes - par;
  return d <= -3 ? "Albatross" : d === -2 ? "Eagle" : d === -1 ? "Birdie" : d === 0 ? "Par" : d === 1 ? "Bogey" : d === 2 ? "Double bogey" : `+${d}`;
}
