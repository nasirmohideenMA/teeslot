import "server-only";
import { db } from "./db";
import { siteUrl } from "./url";
import { gridCentre, parseMet, type Weather } from "./weather";

const FRESH_MS = 30 * 60 * 1000;

/**
 * Current weather at the club's course from MET Norway (free, commercial use allowed under CC BY 4.0, no key; they ask
 * for an identifying User-Agent, caching and a credit line). Kept per club in clubs.extras.weather for 30 minutes, so
 * one club makes at most ~48 calls a day. Returns the last good reading if MET can't be reached, or null.
 */
export async function courseWeather(clubId: string, grid: { west: number; north: number; step: number; cols: number; rows: number } | null): Promise<Weather | null> {
  if (!grid) return null;
  const [row] = await db()`select extras->'weather' as w from clubs where id = ${clubId}`;
  const cached = row?.w as { fetched: number; data: Weather } | null;
  if (cached && Date.now() - cached.fetched < FRESH_MS) return cached.data;
  try {
    const { lat, lng } = gridCentre(grid);
    const res = await fetch(`https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${lat}&lon=${lng}`, {
      headers: { "User-Agent": `TeeSlot/1.0 ${await siteUrl()}`, Accept: "application/json" },
      signal: AbortSignal.timeout(4000),
    });
    const data = res.ok ? parseMet(await res.json()) : null;
    if (!data) return cached?.data ?? null;
    await db()`update clubs set extras = jsonb_set(extras, '{weather}', ${JSON.stringify({ fetched: Date.now(), data })}::jsonb) where id = ${clubId}`;
    return data;
  } catch {
    return cached?.data ?? null;
  }
}
