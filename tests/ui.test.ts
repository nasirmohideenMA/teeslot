import { test } from "node:test";
import assert from "node:assert/strict";
import { activeTab, shownCount } from "../src/lib/nav";

const tabs = [
  { href: "", match: ["", "/book", "/slot"] },
  { href: "/bookings", match: ["/bookings", "/scores", "/competitions"] },
  { href: "/club", match: ["/club", "/events"] },
  { href: "/manage", match: ["/manage", "/staff", "/club/charges", "/competitions/new"] },
];

test("Book tab only for the home page and booking pages", () => {
  assert.equal(activeTab(tabs, ""), "");
  assert.equal(activeTab(tabs, "/book"), "");
  assert.equal(activeTab(tabs, "/slot"), "");
  assert.equal(activeTab(tabs, "/bookingsx"), undefined);
});

test("detail pages belong to their section", () => {
  assert.equal(activeTab(tabs, "/bookings/abc"), "/bookings");
  assert.equal(activeTab(tabs, "/events/1/edit"), "/club");
});

test("the longest prefix wins: staff pages inside Club or My golf go to Manage", () => {
  assert.equal(activeTab(tabs, "/club/charges"), "/manage");
  assert.equal(activeTab(tabs, "/club/notices"), "/club");
  assert.equal(activeTab(tabs, "/competitions/new"), "/manage");
  assert.equal(activeTab(tabs, "/competitions/123"), "/bookings");
});

test("long lists show 20 rows unless more are asked for", () => {
  assert.equal(shownCount(undefined), 20);
  assert.equal(shownCount("40"), 40);
  assert.equal(shownCount("-3"), 20);
  assert.equal(shownCount("abc"), 20);
  assert.equal(shownCount("999999"), 2000);
});

test("daysBetween counts whole days", async () => {
  const { daysBetween } = await import("../src/lib/time");
  assert.equal(daysBetween("2026-12-11", "2026-12-14"), 3);
  assert.equal(daysBetween("2026-12-14", "2026-12-14"), 0);
  assert.equal(daysBetween("2026-02-27", "2026-03-01"), 2);
});

test("weather helpers read MET Norway answers", async () => {
  const { parseMet, skyWords, compass, gridCentre } = await import("../src/lib/weather");
  assert.equal(compass(0), "N");
  assert.equal(compass(315), "NW");
  assert.equal(compass(-90), "W");
  assert.equal(skyWords("partlycloudy_day"), "Partly cloudy");
  assert.equal(skyWords("rainshowersandthunder_night"), "Showers and thunder");
  assert.equal(skyWords("lightsnow"), "Light snow");
  const w = parseMet({
    properties: {
      timeseries: [
        {
          time: "2026-12-14T18:00:00Z",
          data: {
            instant: { details: { air_temperature: 26.4, relative_humidity: 78.2, wind_speed: 3.1, wind_from_direction: 300 } },
            next_1_hours: { summary: { symbol_code: "fair_night" } },
          },
        },
      ],
    },
  });
  assert.deepEqual(w, { temp: 26, humidity: 78, windKmh: 11, windFrom: "NW", windDeg: 300, sky: "Fair", symbol: "fair_night", at: "2026-12-14T18:00:00Z" });
  assert.equal(parseMet({}), null);
  assert.deepEqual(gridCentre({ west: 74.89, north: 12.93, step: 0.0002777778, cols: 33, rows: 33 }), { lat: 12.9254, lng: 74.8946 });
});

test("weather series keeps hourly and six-hourly steps", async () => {
  const { parseMetSeries } = await import("../src/lib/weather");
  const step = (time: string, k: "next_1_hours" | "next_6_hours" | null, rain = 0) => ({
    time,
    data: {
      instant: { details: { air_temperature: 25, relative_humidity: 80, wind_speed: 2, wind_from_direction: 90 } },
      ...(k ? { [k]: { summary: { symbol_code: "rain" }, details: { precipitation_amount: rain } } } : {}),
    },
  });
  const s = parseMetSeries({ properties: { timeseries: [step("2026-12-14T18:00:00Z", "next_1_hours", 0.44), step("2026-12-17T00:00:00Z", "next_6_hours"), step("2026-12-24T00:00:00Z", null)] } });
  assert.equal(s.length, 2);
  assert.equal(s[0].hours, 1);
  assert.equal(s[0].rainMm, 0.4);
  assert.equal(s[1].hours, 6);
  assert.equal(s[1].windFrom, "E");
});

test("handicap trail ends with the GHIN index when it is in play", async () => {
  const { handicapTrail } = await import("../src/lib/handicap");
  const rounds = [
    { played_on: "2026-05-02", indexAfter: null },
    { played_on: "2026-05-10", indexAfter: 13.7 },
    { played_on: "2026-08-01", indexAfter: 13.1 },
    { played_on: "2026-12-01", indexAfter: 12.4 },
  ];
  assert.deepEqual(handicapTrail(rounds, null).map((p) => p.v), [13.7, 13.1, 12.4]);
  assert.deepEqual(handicapTrail(rounds, { v: 12.9, on: "2026-09-01" }).map((p) => p.v), [13.7, 13.1, 12.9]);
  assert.equal(handicapTrail(rounds, null, 2)[0].v, 13.1);
});

test("wind for the hole map: degrees, or the compass point from an older cached reading", async () => {
  const { windOf } = await import("../src/lib/weather");
  assert.deepEqual(windOf({ windKmh: 11, windFrom: "NW", windDeg: 300 }), { kmh: 11, fromDeg: 300 });
  assert.deepEqual(windOf({ windKmh: 11, windFrom: "NW" }), { kmh: 11, fromDeg: 315 });
  assert.equal(windOf(null), null);
});

test("rain warning: the next hour or so with real rain", async () => {
  const { rainSoon } = await import("../src/lib/weather");
  const p = (t: string, rainMm: number, hours: 1 | 6 = 1) => ({ t, hours, rainMm, temp: 25, humidity: 80, windKmh: 10, windFrom: "W", sky: "Rain" });
  const now = Date.parse("2026-12-14T10:20:00Z");
  const series = [p("2026-12-14T10:00:00Z", 0), p("2026-12-14T11:00:00Z", 1.2), p("2026-12-14T12:00:00Z", 3)];
  assert.deepEqual(rainSoon(series, now), { at: "2026-12-14T11:00:00Z", mm: 1.2 });
  // Under way now.
  assert.equal(rainSoon([p("2026-12-14T10:00:00Z", 0.5)], now)?.mm, 0.5);
  // Drizzle under 0.3 mm, too far ahead, already over, or 6-hour steps: no warning.
  assert.equal(rainSoon([p("2026-12-14T11:00:00Z", 0.1)], now), null);
  assert.equal(rainSoon([p("2026-12-14T13:00:00Z", 5)], now), null);
  assert.equal(rainSoon([p("2026-12-14T08:00:00Z", 5)], now), null);
  assert.equal(rainSoon([p("2026-12-14T11:00:00Z", 5, 6)], now), null);
  assert.equal(rainSoon([], now), null);
});

test("weather icon kinds and the Home card's next hours", async () => {
  const { skyKind, isNight, nextHours } = await import("../src/lib/weather");
  assert.equal(skyKind("clearsky_day"), "clear");
  assert.equal(skyKind("fair_night"), "partly");
  assert.equal(skyKind("Partly cloudy"), "partly");
  assert.equal(skyKind("cloudy"), "cloudy");
  assert.equal(skyKind("lightrainshowers_day"), "rain");
  assert.equal(skyKind("Light showers and thunder"), "thunder");
  assert.equal(skyKind("fog"), "fog");
  assert.equal(isNight("clearsky_night", "2026-12-15T06:00:00Z", "Asia/Kolkata"), true);
  assert.equal(isNight("", "2026-12-15T15:00:00Z", "Asia/Kolkata"), true); // 8:30 PM IST
  assert.equal(isNight("", "2026-12-15T06:00:00Z", "Asia/Kolkata"), false);
  // Hourly steps from 03:00Z (8:30 AM IST); Kolkata is +5:30 so no step lands on a whole local hour there.
  const step = (t: string) => ({ t, hours: 1 as const, temp: 25, humidity: 80, windKmh: 5, windFrom: "N", rainMm: 0, sky: "Fair" });
  const series = Array.from({ length: 12 }, (_, i) => step(new Date(Date.UTC(2026, 11, 15, 3 + i)).toISOString()));
  assert.deepEqual(nextHours(series, Date.UTC(2026, 11, 15, 3), "Asia/Dubai").map((p) => p.label), ["9", "12", "3"]);
});

test("next hours in India show the half hour", async () => {
  const { nextHours } = await import("../src/lib/weather");
  const step = (t: string) => ({ t, hours: 1 as const, temp: 25, humidity: 80, windKmh: 5, windFrom: "N", rainMm: 0, sky: "Fair" });
  const series = Array.from({ length: 12 }, (_, i) => step(new Date(Date.UTC(2026, 11, 15, 3 + i)).toISOString()));
  assert.deepEqual(nextHours(series, Date.UTC(2026, 11, 15, 3), "Asia/Kolkata").map((p) => p.label), ["9:30", "12:30", "3:30"]);
});
