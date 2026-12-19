import Link from "@/components/ui/Link";
import { requireMember } from "@/lib/data";
import { courseHeights } from "@/lib/course-data";
import { courseWeather } from "@/lib/weather-data";
import { feltGust, feltMph, type ForecastPoint } from "@/lib/weather";
import Icon from "@/components/ui/Icon";

const VIEWS = [
  { key: "today", label: "Today", days: 1 },
  { key: "3", label: "3 days", days: 3 },
  { key: "7", label: "7 days", days: 7 },
] as const;

/** Forecast for the course: now, then hour by hour for today, 3 days or 7 days. Data: MET Norway. */
export default async function WeatherPage({
  params,
  searchParams,
}: {
  params: Promise<{ club: string }>;
  searchParams: Promise<{ view?: string }>;
}) {
  const slug = (await params).club;
  const { club, now } = await requireMember(slug);
  const want = (await searchParams).view;
  const view = VIEWS.find((v) => v.key === want) ?? VIEWS[0];
  const heights = await courseHeights(club.id);
  const weather = await courseWeather(club.id, heights);
  const altitude = heights ? medianHeight(heights.h) : null;
  const tz = club.timezone;
  const day = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
  const lastDay = addDays(now.date, view.days - 1);
  const nowMs = Date.now();
  // Steps still ahead (a step counts until it ends), within the chosen days.
  const steps = (weather?.series ?? []).filter((p) => Date.parse(p.t) + p.hours * 36e5 > nowMs && day(p.t) <= lastDay);
  const byDay = new Map<string, ForecastPoint[]>();
  for (const p of steps) byDay.set(day(p.t), [...(byDay.get(day(p.t)) ?? []), p]);
  const firstSix = steps.find((p) => p.hours === 6);

  return (
    <div className="rise mx-auto max-w-lg">
      <Link href={`/${slug}`} className="-ml-1 inline-flex min-h-11 items-center gap-1 text-sm text-muted hover:text-ink">
        <Icon name="back" className="size-4" />
        Home
      </Link>
      <h1>Weather</h1>
      <p className="muted mt-1">{club.name}</p>

      {weather ? (
        <section className="card-hero mt-4 p-5" data-testid="weather-now">
          <span className="eyebrow text-white/70">Now on the course</span>
          <div className="mt-2 flex items-end justify-between gap-4">
            <div>
              <span className="num block text-5xl leading-none font-semibold tracking-tight">{weather.now.temp}°</span>
              <span className="mt-2 block text-white/85">{weather.now.sky}</span>
            </div>
            <Icon name="sun" className="size-12 text-white/70" />
          </div>
          <dl className="num mt-4 grid grid-cols-3 gap-2 border-t border-white/15 pt-3 text-sm">
            <div>
              <dt className="text-xs text-white/60">Humidity</dt>
              <dd className="font-semibold">{weather.now.humidity}%</dd>
            </div>
            <div>
              <dt className="text-xs text-white/60">Wind</dt>
              <dd className="font-semibold">
                {feltMph(weather.now.windKmh)} mph {weather.now.windFrom}
                {feltGust(weather.now) != null && <span className="block text-xs font-medium text-amber-200">Gusts {feltGust(weather.now)}</span>}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-white/60">Altitude</dt>
              <dd className="font-semibold">{altitude != null ? `${altitude} m` : "–"}</dd>
            </div>
          </dl>
        </section>
      ) : (
        <p className="empty mt-4">
          The forecast isn&apos;t available right now. Please try again in a little while.
          {altitude != null && <span className="block">Altitude about {altitude} m.</span>}
        </p>
      )}

      {weather && (
        <>
          <nav className="seg mt-5" aria-label="Forecast length">
            {VIEWS.map((v) => (
              <Link key={v.key} href={`/${slug}/weather${v.key === "today" ? "" : `?view=${v.key}`}`} aria-current={v.key === view.key ? "page" : undefined}>
                {v.label}
              </Link>
            ))}
          </nav>

          {[...byDay.entries()].map(([d, list]) => {
            const temps = list.map((p) => p.temp);
            const rain = list.reduce((a, p) => a + p.rainMm, 0);
            return (
              <section key={d}>
                <h2 className="section-title flex items-baseline justify-between">
                  <span>{d === now.date ? "Today" : d === addDays(now.date, 1) ? "Tomorrow" : dayName(d)}</span>
                  <span className="num font-medium tracking-normal normal-case">
                    {Math.min(...temps)}° to {Math.max(...temps)}°{rain >= 0.1 ? ` · ${round1(rain)} mm rain` : ""}
                  </span>
                </h2>
                <ul className="list">
                  {list.map((p) => (
                    <li key={p.t} className="num flex min-h-12 items-center gap-3 px-4 py-2 text-sm">
                      <span className="w-[4.75rem] shrink-0 font-medium">{timeLabel(p, tz)}</span>
                      <span className="min-w-0 flex-1 text-ink-soft">
                        <span className="block truncate">{p.sky}</span>
                        {p.rainMm >= 0.1 && <span className="block text-xs font-medium text-sky-700">{p.rainMm} mm rain</span>}
                      </span>
                      <span className="w-[4.75rem] shrink-0 text-right text-xs text-muted">
                        {feltMph(p.windKmh)} mph {p.windFrom}
                        {feltGust(p) != null && <span className="block text-amber-700">Gusts {feltGust(p)}</span>}
                      </span>
                      <span className="w-9 shrink-0 text-right text-base font-semibold">{p.temp}°</span>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
          {firstSix && view.days > 1 && (
            <p className="mt-4 text-xs text-muted">Hour by hour for about the next two and a half days, then in 6-hour steps: morning, afternoon, evening and night.</p>
          )}
          <p className="mt-4 text-[0.6875rem] text-faint">Weather: MET Norway. Updated every 30 minutes.</p>
        </>
      )}
    </div>
  );
}

function timeLabel(p: ForecastPoint, tz: string) {
  const f = (ms: number) => new Intl.DateTimeFormat("en-IN", { timeZone: tz, hour: "numeric", hour12: true }).format(new Date(ms)).toUpperCase();
  const start = Date.parse(p.t);
  if (p.hours === 1) return f(start);
  // 6-hour steps read as part of the day (start hour in club time).
  const h = Number(new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "numeric", hourCycle: "h23" }).format(new Date(start)));
  return h >= 3 && h < 9 ? "Morning" : h >= 9 && h < 15 ? "Afternoon" : h >= 15 && h < 21 ? "Evening" : "Night";
}

function dayName(d: string) {
  return new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", weekday: "long", day: "numeric", month: "short" }).format(new Date(`${d}T00:00:00Z`));
}

function addDays(d: string, n: number) {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}

const round1 = (n: number) => Math.round(n * 10) / 10;

function medianHeight(h: number[]): number | null {
  if (!h.length) return null;
  const s = [...h].sort((a, b) => a - b);
  return Math.round(s[Math.floor(s.length / 2)] / 5) * 5;
}
