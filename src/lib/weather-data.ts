import "server-only";
import { db } from "./db";
import { siteUrl } from "./url";
import { gridCentre, parseMet, parseMetSeries, type ForecastPoint, type Weather } from "./weather";

const FRESH_MS = 30 * 60 * 1000;
type Grid = { west: number; north: number; step: number; cols: number; rows: number };
export type CourseWeather = { now: Weather; series: ForecastPoint[] };

/**
 * Weather at the club's course from MET Norway (free, commercial use allowed under CC BY 4.0, no key; they ask for an
 * identifying User-Agent, caching and a credit line). Kept per club in clubs.extras.weather for 30 minutes, so one club
 * makes at most ~48 calls a day. Returns the last good reading if MET can't be reached, or null.
 */
export async function courseWeather(clubId: string, grid: Grid | null): Promise<CourseWeather | null> {
  if (!grid) return null;
  const [row] = await db()`select extras->'weather' as w from clubs where id = ${clubId}`;
  // Older saves stored the cache as a JSON string inside the jsonb, which was never read back as a cache.
  const raw = typeof row?.w === "string" ? safeParse(row.w) : row?.w;
  const cached = raw as { fetched: number; data: Weather; series?: ForecastPoint[] } | null;
  const fromCache = cached?.data ? { now: cached.data, series: cached.series ?? [] } : null;
  if (fromCache && Date.now() - cached!.fetched < FRESH_MS && cached!.series) return fromCache;
  try {
    const { lat, lng } = gridCentre(grid);
    const res = await fetch(`https://api.met.no/weatherapi/locationforecast/2.0/complete?lat=${lat}&lon=${lng}`, {
      headers: { "User-Agent": `TeeSlot/1.0 ${await siteUrl()}`, Accept: "application/json" },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) {
      console.warn(`weather: MET Norway answered ${res.status}`);
      return fromCache;
    }
    const json = await res.json();
    const data = parseMet(json);
    if (!data) return fromCache;
    const series = parseMetSeries(json);
    await db()`update clubs set extras = jsonb_set(extras, '{weather}', ${db().json({ fetched: Date.now(), data, series } as never)}) where id = ${clubId}`;
    return { now: data, series };
  } catch (e) {
    console.warn("weather: MET Norway not reached", e instanceof Error ? e.message : e);
    return fromCache;
  }
}

function safeParse(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}
