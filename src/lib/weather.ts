// Pure helpers for the course weather card (no server-only imports, unit tested). Data: MET Norway Locationforecast
// ("complete", which adds gusts to "compact").
import { feltWind, mph, strongGustMph } from "./course";

export type Weather = {
  temp: number; // °C
  humidity: number; // %
  windKmh: number; // forecast at 10 m; members see the felt wind (lib/course feltWind)
  gustKmh?: number; // strongest gust expected (MET "complete" forecast; older readings have none)
  windFrom: string; // compass point the wind blows from, e.g. "NW"
  windDeg?: number; // the same in degrees (readings cached before it was kept have only the compass point)
  sky: string; // plain words, e.g. "Partly cloudy"
  symbol: string; // MET symbol code, e.g. "partlycloudy_day"
  at: string; // forecast time (ISO)
  pressure?: number; // air pressure at sea level, hPa (readings cached before it was kept have none)
};

/** Wind as felt on an open hole, in whole mph (the forecast at 10 m is about double; see lib/course feltWind). */
export function feltMph(kmh: number): number {
  return mph((feltWind({ kmh, fromDeg: 0 })?.kmh ?? 0));
}

/** Strong gusts as felt on an open hole, in mph; null when not strong or not forecast. */
export function feltGust(w: { windKmh: number; gustKmh?: number }): number | null {
  const f = feltWind({ kmh: w.windKmh, fromDeg: 0, gustKmh: w.gustKmh ?? null });
  return f ? strongGustMph(f.kmh, f.gustKmh) : null;
}

const COMPASS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];

/** Wind for the hole map: speed and the direction it blows from in degrees (from the compass point if that's all we have). */
export function windOf(w: Pick<Weather, "windKmh" | "windFrom" | "windDeg" | "gustKmh"> | null | undefined): { kmh: number; fromDeg: number; gustKmh?: number } | null {
  if (!w || !Number.isFinite(w.windKmh)) return null;
  const i = COMPASS.indexOf(w.windFrom);
  const deg = typeof w.windDeg === "number" && Number.isFinite(w.windDeg) ? w.windDeg : i >= 0 ? i * 45 : null;
  if (deg == null) return null;
  return typeof w.gustKmh === "number" && Number.isFinite(w.gustKmh) ? { kmh: w.windKmh, fromDeg: deg, gustKmh: w.gustKmh } : { kmh: w.windKmh, fromDeg: deg };
}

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

/** Reads the current conditions out of a Locationforecast 2.0 "compact" or "complete" answer. Null if it isn't one. */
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
    ...(typeof d.wind_speed_of_gust === "number" ? { gustKmh: Math.round(d.wind_speed_of_gust * 3.6) } : {}),
    windFrom: compass(d.wind_from_direction ?? 0),
    windDeg: Math.round(d.wind_from_direction ?? 0),
    sky: symbol ? skyWords(symbol) : "",
    symbol,
    at: first.time,
    ...(typeof d.air_pressure_at_sea_level === "number" ? { pressure: Math.round(d.air_pressure_at_sea_level) } : {}),
  };
}

/** Middle of a course height grid ({west, north, step, cols, rows}), to 4 decimals as MET asks. */
export function gridCentre(g: { west: number; north: number; step: number; cols: number; rows: number }) {
  const r = (n: number) => Math.round(n * 1e4) / 1e4;
  return { lat: r(g.north - (g.rows * g.step) / 2), lng: r(g.west + (g.cols * g.step) / 2) };
}

/** One forecast step: hourly for about the next two and a half days, then every six hours (MET's own steps). */
export type ForecastPoint = {
  t: string; // ISO time (UTC) the step starts
  hours: 1 | 6; // how long the step covers
  temp: number;
  humidity: number;
  windKmh: number;
  gustKmh?: number;
  windFrom: string;
  rainMm: number; // rain expected during the step
  sky: string;
  symbol?: string; // MET symbol code (forecasts cached before it was kept have only the words)
};

/** Every step of a Locationforecast 2.0 "compact" answer, for the forecast page. */
export function parseMetSeries(json: unknown): ForecastPoint[] {
  const ts = (json as { properties?: { timeseries?: unknown[] } })?.properties?.timeseries;
  if (!Array.isArray(ts)) return [];
  const out: ForecastPoint[] = [];
  for (const s of ts as { time?: string; data?: Record<string, unknown> }[]) {
    const d = (s.data?.instant as { details?: Record<string, number> } | undefined)?.details;
    if (!s.time || !d || typeof d.air_temperature !== "number") continue;
    type Next = { summary?: { symbol_code?: string }; details?: { precipitation_amount?: number } };
    const one = s.data?.next_1_hours as Next | undefined;
    const six = s.data?.next_6_hours as Next | undefined;
    const next = one ?? six;
    if (!next) continue; // the last steps carry no outlook
    out.push({
      t: s.time,
      hours: one ? 1 : 6,
      temp: Math.round(d.air_temperature),
      humidity: Math.round(d.relative_humidity ?? 0),
      windKmh: Math.round((d.wind_speed ?? 0) * 3.6),
      ...(typeof d.wind_speed_of_gust === "number" ? { gustKmh: Math.round(d.wind_speed_of_gust * 3.6) } : {}),
      windFrom: compass(d.wind_from_direction ?? 0),
      rainMm: Math.round((next.details?.precipitation_amount ?? 0) * 10) / 10,
      sky: next.summary?.symbol_code ? skyWords(next.summary.symbol_code) : "",
      symbol: next.summary?.symbol_code ?? "",
    });
  }
  return out;
}

/**
 * Rain worth a warning on the course: the first hourly step that starts within the next `withinMin` minutes
 * (or is under way now) with at least 0.3 mm. Null when none, or when the forecast has no hourly steps.
 */
export function rainSoon(series: ForecastPoint[], nowMs: number, withinMin = 90): { at: string; mm: number } | null {
  for (const p of series ?? []) {
    if (!p || p.hours !== 1 || !(p.rainMm >= 0.3)) continue;
    const start = Date.parse(p.t);
    if (!Number.isFinite(start)) continue;
    if (start + 60 * 60_000 <= nowMs) continue; // already over
    if (start > nowMs + withinMin * 60_000) break;
    return { at: p.t, mm: p.rainMm };
  }
  return null;
}

/** The kind of weather, for the animated icon. */
export type SkyKind = "clear" | "partly" | "cloudy" | "rain" | "thunder" | "fog";

/** Sorts a MET symbol code or our plain words ("Light showers", "partlycloudy_day") into one icon kind. */
export function skyKind(symbolOrWords: string | null | undefined): SkyKind {
  const s = (symbolOrWords ?? "").toLowerCase().replace(/[^a-z]/g, "");
  if (s.includes("thunder")) return "thunder";
  if (/rain|shower|sleet|snow|drizzle/.test(s)) return "rain";
  if (s.includes("fog") || s.includes("mist")) return "fog";
  if (s.startsWith("partlycloudy") || s.startsWith("fair")) return "partly";
  if (s.startsWith("cloudy")) return "cloudy";
  return "clear";
}

/** Night for the icon: MET says so in the symbol code; otherwise go by the club's local hour (7 PM to 6 AM). */
export function isNight(symbol: string | null | undefined, iso: string, timeZone: string): boolean {
  if (symbol?.endsWith("_night")) return true;
  if (symbol?.endsWith("_day")) return false;
  const h = localHour(iso, timeZone);
  return h >= 19 || h < 6;
}

function localHour(iso: string, timeZone: string): number {
  const h = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", hourCycle: "h23" }).format(new Date(iso));
  return Number(h) % 24;
}

/**
 * The next few hourly steps that fall on the club's local 3-hour marks (6, 9, 12, 3 PM...), after now:
 * a short "later today" row for the Home weather card.
 */
export function nextHours(series: ForecastPoint[], nowMs: number, timeZone: string, count = 3): (ForecastPoint & { label: string })[] {
  const out: (ForecastPoint & { label: string })[] = [];
  for (const p of series ?? []) {
    if (out.length >= count) break;
    const start = Date.parse(p.t);
    if (!Number.isFinite(start) || start <= nowMs || p.hours !== 1) continue;
    const h = localHour(p.t, timeZone);
    if (h % 3 !== 0) continue;
    // Half-hour zones (India) put MET's whole UTC hours at :30 local; show that rather than round it away.
    const m = new Date(p.t).toLocaleString("en-GB", { timeZone, minute: "2-digit" }).padStart(2, "0");
    // No AM/PM: the three marks run on from now, so the clock time alone is clear and fits a half-width card.
    const label = `${h % 12 || 12}${m === "00" ? "" : `:${m}`}`;
    out.push({ ...p, label });
  }
  return out;
}
