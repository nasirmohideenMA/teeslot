import type { SkyKind } from "@/lib/weather";

/**
 * A small coloured weather picture that moves gently: the sun turns, clouds drift, rain falls, lightning flickers,
 * mist slides, the moon bobs. `still` draws it without motion (for small repeats). Motion stops for people who ask
 * their phone for reduced motion (see .wx-* in globals.css).
 */
export default function WeatherIcon({ kind, night = false, still = false, className = "" }: { kind: SkyKind; night?: boolean; still?: boolean; className?: string }) {
  const sunOrMoon = night ? <Moon x={kind === "clear" ? 0 : -5} y={kind === "clear" ? 0 : -6} small={kind !== "clear"} /> : <Sun x={kind === "clear" ? 0 : -5} y={kind === "clear" ? 0 : -6} small={kind !== "clear"} />;
  return (
    <svg viewBox="0 0 48 48" className={`${still ? "wx-still " : ""}${className}`} aria-hidden="true" data-kind={kind} data-night={night || undefined}>
      {kind === "clear" && sunOrMoon}
      {kind === "partly" && (
        <>
          {sunOrMoon}
          <Cloud className="wx-drift" x={4} y={6} fill="#ffffff" stroke="#cbd5e1" />
        </>
      )}
      {kind === "cloudy" && (
        <>
          <Cloud className="wx-drift-slow" x={-6} y={-6} fill="#e2e8f0" stroke="#cbd5e1" scale={0.8} />
          <Cloud className="wx-drift" x={2} y={4} fill="#f8fafc" stroke="#94a3b8" />
        </>
      )}
      {kind === "rain" && (
        <>
          <Cloud x={0} y={-4} fill="#e2e8f0" stroke="#94a3b8" />
          {[15, 23, 31].map((x, i) => (
            <line key={x} className="wx-drop" style={{ animationDelay: `${i * 0.35}s` }} x1={x} y1={33} x2={x - 2} y2={39} stroke="#0284c7" strokeWidth={2.4} strokeLinecap="round" />
          ))}
        </>
      )}
      {kind === "thunder" && (
        <>
          <Cloud x={0} y={-5} fill="#cbd5e1" stroke="#64748b" />
          <path className="wx-flash" d="M25 30l-5 8h5l-3 7 8-10h-5l3-5z" fill="#f59e0b" stroke="#d97706" strokeWidth={0.8} strokeLinejoin="round" />
        </>
      )}
      {kind === "fog" && (
        <>
          <Cloud x={0} y={-7} fill="#f1f5f9" stroke="#cbd5e1" />
          {[30, 36, 42].map((y, i) => (
            <line key={y} className="wx-mist" style={{ animationDelay: `${i * 0.6}s` }} x1={10 + (i % 2) * 4} y1={y} x2={38 - (i % 2) * 4} y2={y} stroke="#94a3b8" strokeWidth={2.4} strokeLinecap="round" />
          ))}
        </>
      )}
    </svg>
  );
}

function Sun({ x, y, small }: { x: number; y: number; small: boolean }) {
  const s = small ? 0.72 : 1;
  return (
    <g transform={`translate(${24 + x} ${24 + y}) scale(${s})`}>
      <g className="wx-spin">
        {Array.from({ length: 8 }, (_, i) => (
          <line key={i} x1={0} y1={-15} x2={0} y2={-20} stroke="#f59e0b" strokeWidth={2.6} strokeLinecap="round" transform={`rotate(${i * 45})`} />
        ))}
      </g>
      <circle r={10} fill="#fbbf24" stroke="#f59e0b" strokeWidth={1.2} className="wx-glow" />
    </g>
  );
}

function Moon({ x, y, small }: { x: number; y: number; small: boolean }) {
  const s = small ? 0.75 : 1;
  return (
    <g transform={`translate(${24 + x} ${24 + y}) scale(${s})`}>
      <g className="wx-bob">
        <path d="M5 -13a13 13 0 1 0 8 21a11 11 0 0 1 -8 -21z" fill="#fde68a" stroke="#eab308" strokeWidth={1.2} strokeLinejoin="round" />
        <circle cx={10} cy={-12} r={1.2} fill="#facc15" className="wx-twinkle" />
      </g>
    </g>
  );
}

/** A rounded cloud about 30 wide, its centre near (24, 28) before the offset. */
function Cloud({ x, y, fill, stroke, scale = 1, className }: { x: number; y: number; fill: string; stroke: string; scale?: number; className?: string }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <g className={className}>
        <path
          transform={`translate(24 28) scale(${scale}) translate(-24 -28)`}
          d="M14 35h21a7 7 0 0 0 0-14a10 10 0 0 0-19-2a7.5 7.5 0 0 0-2 16z"
          fill={fill}
          stroke={stroke}
          strokeWidth={1.4}
          strokeLinejoin="round"
        />
      </g>
    </g>
  );
}
