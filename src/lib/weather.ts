// Pure helpers for the course weather card (no server-only imports, unit tested). Data: MET Norway Locationforecast.

export type Weather = {
  temp: number; // °C
  humidity: number; // %
  windKmh: number;
  windFrom: string; // compass point the wind blows from, e.g. "NW"
  sky: string; // plain words, e.g. "Partly cloudy"
  symbol: string; // MET symbol code, e.g. "partlycloudy_day"
  at: string; // forecast time (ISO)
};

const COMPASS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];

/** The compass point for a wind direction in degrees. */
export function compass(deg: number): string {
  return COMPASS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}

const SKY: Record<string, string> = {
  clearsky: "Clear",
  fair: "Fair",
  partlycloudy: "Partly cloudy",
  cloudy: "Cloudy",
  fog: "Fog",
  lightrain: "Light rain",
  rain: "Rain",
  heavyrain: "Heavy rain",
  lightrainshowers: "Light showers",
  rainshowers: "Showers",
  heavyrainshowers: "Heavy showers",
};

/** Plain words for a MET symbol code ("lightrainshowersandthunder_day" → "Light showers and thunder"). */
export function skyWords(symbol: string): string {
  const base = symbol.replace(/_(day|night|polartwilight)$/, "");
  const thunder = base.endsWith("andthunder");
  const core = thunder ? base.slice(0, -"andthunder".length) : base;
  const words = SKY[core] ?? core.replace(/([a-z])(rain|showers|snow|sleet)/g, "$1 $2");
  const all = thunder ? `${words} and thunder` : words;
  return all.charAt(0).toUpperCase() + all.slice(1);
}

/** Reads the current conditions out of a Locationforecast 2.0 "compact" answer. Null if it isn't one. */
export function parseMet(json: unknown): Weather | null {
  const ts = (json as { properties?: { timeseries?: unknown[] } })?.properties?.timeseries;
  const first = Array.isArray(ts) ? (ts[0] as { time?: string; data?: Record<string, unknown> }) : null;
  const d = (first?.data?.instant as { details?: Record<string, number> } | undefined)?.details;
  if (!first?.time || !d || typeof d.air_temperature !== "number") return null;
  const next =
    (first.data?.next_1_hours as { summary?: { symbol_code?: string } } | undefined) ??
    (first.data?.next_6_hours as { summary?: { symbol_code?: string } } | undefined);
  const symbol = next?.summary?.symbol_code ?? "";
  return {
    temp: Math.round(d.air_temperature),
    humidity: Math.round(d.relative_humidity ?? 0),
    windKmh: Math.round((d.wind_speed ?? 0) * 3.6),
    windFrom: compass(d.wind_from_direction ?? 0),
    sky: symbol ? skyWords(symbol) : "",
    symbol,
    at: first.time,
  };
}

/** Middle of a course height grid ({west, north, step, cols, rows}), to 4 decimals as MET asks. */
export function gridCentre(g: { west: number; north: number; step: number; cols: number; rows: number }) {
  const r = (n: number) => Math.round(n * 1e4) / 1e4;
  return { lat: r(g.north - (g.rows * g.step) / 2), lng: r(g.west + (g.cols * g.step) / 2) };
}
