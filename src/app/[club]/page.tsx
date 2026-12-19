import Link from "@/components/ui/Link";
import { redirect } from "next/navigation";
import { myBookings, requireMember } from "@/lib/data";
import { minutesUntil } from "@/lib/rules";
import { formatDate, formatTime } from "@/lib/time";
import { handicapOf, roundsOf, roundsToAccept, roundsToConfirm, teeMap, teeSets } from "@/lib/scores";
import { formatIndex, grossOf, handicapTrail, isHistory, type TrailPoint } from "@/lib/handicap";
import { carryOn, toParText } from "@/lib/play";
import { roundTotals } from "@/lib/card-score";
import { activeGroupId, liveCard } from "@/lib/play-data";
import { listCompetitions } from "@/lib/tournaments";
import { accountOf, getAccount } from "@/lib/ledger";
import { formatMoney } from "@/lib/billing";
import { listNotices } from "@/lib/extras-data";
import { sortNotices } from "@/lib/extras";
import { myEventIds, upcomingEvents } from "@/lib/events-data";
import { courseHeights } from "@/lib/course-data";
import { courseWeather, type CourseWeather } from "@/lib/weather-data";
import { feltMph, isNight, nextHours, skyKind } from "@/lib/weather";
import WeatherIcon from "@/components/ui/WeatherIcon";
import { landingFor, landingLabel } from "@/lib/permissions";
import { db } from "@/lib/db";
import Icon from "@/components/ui/Icon";
import Avatar from "@/components/booking/Avatar";
import PlayHero from "@/components/play/PlayHero";

/** Home: all about the member. A short header, then one card per topic; each card opens its full page. */
export default async function Home({
  params,
  searchParams,
}: {
  params: Promise<{ club: string }>;
  searchParams: Promise<{ date?: string; tee?: string; saved?: string }>;
}) {
  const slug = (await params).club;
  const sp = await searchParams;
  // Old links to the booking grid (it used to be the first screen) still land on it.
  if (sp.date || sp.tee) redirect(`/${slug}/tee-times?${new URLSearchParams({ ...(sp.date && { date: sp.date }), ...(sp.tee && { tee: sp.tee }) })}`);
  const { club, member, now } = await requireMember(slug);
  const tees = await teeMap(club.id);
  const [history, mine, toAccept, toConfirm, bookings, comps, entries, account, active, groupId, events, going, allNotices, heights, coach] =
    await Promise.all([
      handicapOf(club.id, member.id, tees),
      roundsOf(club.id, member.id),
      roundsToAccept(club.id, member.id),
      roundsToConfirm(club.id, member.id),
      myBookings(club.id, member.id, now.date),
      listCompetitions(club.id),
      db()`select competition_id, status from comp_entries where member_id = ${member.id} and status <> 'withdrawn'`,
      getAccount(club, accountOf(member), now.date),
      teeSets(club.id),
      activeGroupId(club.id, member.id, now.date),
      upcomingEvents(club.id, now.date),
      myEventIds(club.id, member.id),
      listNotices(club.id),
      courseHeights(club.id),
      member.role === "staff"
        ? db()`select 1 from coaches where club_id = ${club.id} and member_id = ${member.id} and active`.then((r) => r.length > 0)
        : false,
    ]);

  const card = groupId ? await liveCard(club.id, groupId) : null;
  const playing = card ? carryOn(card, member.id, (tees.get(card.teeId) ?? active[0])?.par ?? null) : null;
  // Committee, staff and the secretary also play: their work screen is one tap away.
  const desk = member.role === "member" ? null : landingFor(member, { coach });

  // The handicap in play: the official GHIN index when the club uses it and one is entered.
  const [ghin] =
    club.rules.handicapSource === "ghin"
      ? await db()`select official_index::float8 as v, official_index_on::text as on from members where id = ${member.id} and official_index is not null`
      : [];
  const trail = handicapTrail(history.rounds, ghin ? { v: ghin.v as number, on: (ghin.on as string | null) ?? null } : null);
  const playingIndex = ghin ? (ghin.v as number) : history.index;
  const upcoming = bookings.filter((b) => minutesUntil(now, b.play_date, b.tee_time) > -60);
  const next = upcoming[0];
  const last = mine[0];
  const lastTee = last ? tees.get(last.tee_set_id) : undefined;
  const lastPar = last && lastTee ? (last.holes === 18 ? lastTee.par : lastTee.par.slice(last.start_hole - 1, last.start_hole + 8)).reduce((a, b) => a + b, 0) : null;
  const lastGross = last ? grossOf(last) : 0;
  const lastNet = last && lastTee && !isHistory(last) ? roundTotals(last, lastTee, history) : null;

  const myComp = new Map(entries.map((e) => [e.competition_id as string, e.status as string]));
  const comingComps = comps.filter((c) => !c.results_published && c.play_date >= now.date);
  const compRows = [...comingComps.filter((c) => myComp.has(c.id)), ...comingComps.filter((c) => !myComp.has(c.id))].slice(0, 3);
  const notices = sortNotices(allNotices, now.date);
  const balance = account.status.balance;
  const altitude = medianHeight(heights);
  const weather = await courseWeather(club.id, heights);
  const greeting = now.minutes < 12 * 60 ? "Good morning" : now.minutes < 17 * 60 ? "Good afternoon" : "Good evening";
  const memberNo = (member as { member_no?: string | null }).member_no;
  const c = `/${slug}`;

  return (
    <div className="rise mx-auto max-w-lg space-y-3">
      {/* Who: photo, full name, member number and handicap. */}
      <Link href={`${c}/me`} className="mb-2 flex items-center gap-4 py-1" data-testid="home-head">
        <Avatar name={member.name} photo={member.photo} size={60} />
        <span className="min-w-0 flex-1">
          <span className="block text-sm text-muted">{greeting},</span>
          <span className="block truncate text-[1.375rem] leading-tight font-semibold tracking-[-0.02em]">{member.name}</span>
          <span className="num mt-0.5 block truncate text-sm text-muted">
            {[memberNo && `No. ${memberNo}`, `Handicap ${formatIndex(playingIndex)}`].filter(Boolean).join(" · ")}
            {member.club_role && <span className="pill ml-2 align-middle">{member.club_role}</span>}
          </span>
        </span>
      </Link>

      {sp.saved && <p className="note-ok">Round sent. It counts once each player accepts their score and a partner attests it.</p>}
      {playing && <PlayHero slug={slug} active={playing} />}
      {toAccept.length > 0 && (
        <Link href={`${c}/scores/${toAccept[0].id}`} className="note-warn flex min-h-12 items-center justify-between gap-3 font-medium" data-testid="to-accept">
          <span>
            Check your score from {toAccept[0].played_on === now.date ? "today" : "your last round"}: {grossOf(toAccept[0])}
          </span>
          <Icon name="chevron" className="size-4 shrink-0" />
        </Link>
      )}
      {toConfirm.length > 0 && (
        <Link href={`${c}/scores`} className="note-warn flex min-h-12 items-center justify-between gap-3 font-medium" data-testid="to-confirm">
          <span>Attest {toConfirm.length === 1 ? `${toConfirm[0].member_name}'s score` : `${toConfirm.length} partners' scores`}</span>
          <Icon name="chevron" className="size-4 shrink-0" />
        </Link>
      )}
      {desk && (
        <Link href={`${c}${desk}`} className="card flex items-center gap-4 p-4" data-testid="my-desk">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand">
            <Icon name="manage" className="size-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="eyebrow block text-muted">Your work</span>
            <span className="block truncate font-semibold">{landingLabel(desk)}</span>
          </span>
          <Icon name="chevron" className="chev size-4" />
        </Link>
      )}

      {/* Next tee time, with booking one tap away. */}
      <section className="card-hero p-5" data-testid="next-tee">
        <div className="flex items-start justify-between gap-3">
          <span className="eyebrow text-white/70">Next tee time</span>
          {upcoming.length > 1 && (
            <Link href={`${c}/bookings`} className="-mt-1 -mr-1 rounded-full px-2 py-1 text-xs font-semibold text-white/80 hover:bg-white/10">
              +{upcoming.length - 1} more
            </Link>
          )}
        </div>
        {next ? (
          <Link href={`${c}/bookings/${next.id}`} className="mt-1 flex items-center gap-3">
            <span className="min-w-0 flex-1">
              <span className="num block text-2xl font-semibold tracking-tight">
                {next.play_date === now.date ? "Today" : formatDate(next.play_date)} · {formatTime(next.tee_time)}
              </span>
              <span className="block truncate text-sm text-white/75">
                Hole {next.start_tee} · {next.players.filter((p) => p.member_id !== member.id).map((p) => p.name).join(", ") || "Just you"}
              </span>
            </span>
            <Icon name="chevron" className="size-4 shrink-0 text-white/70" />
          </Link>
        ) : (
          <p className="mt-1 text-lg font-semibold">Nothing booked yet</p>
        )}
        <Link
          href={`${c}/tee-times`}
          className="mt-4 flex min-h-11 items-center justify-center gap-2 rounded-[var(--radius-control)] bg-white text-[0.9375rem] font-semibold text-brand-dark transition active:scale-[0.98]"
          data-testid="book-tee"
        >
          <Icon name="book" className="size-5" />
          Book a tee time
        </Link>
      </section>

      {/* The numbers, two by two. */}
      <div className="grid grid-cols-2 gap-3">
        <Tile href={`${c}/scores`} label="Handicap" testid="tile-handicap">
          <HandicapTrail now={playingIndex} trail={trail} />
        </Tile>
        <WeatherTile href={`${c}/weather`} weather={weather} altitude={altitude} timeZone={club.timezone} />
        <Tile href={last ? `${c}/scores/${last.id}` : `${c}/scores`} label="Last round" testid="tile-last">
          <span className="flex items-baseline gap-1.5">
            <b className="num text-[1.75rem] leading-none font-semibold tracking-tight">{last ? lastGross : "–"}</b>
            {last && lastPar != null && !last.course_name && <span className="num text-sm text-muted">{toParText(lastGross - lastPar)}</span>}
          </span>
          <span className="truncate text-sm text-muted">
            {last ? (lastNet?.net != null ? `Net ${lastNet.net} · ${lastNet.points} pts` : last.holes === 18 ? "18 holes" : "9 holes") : "Play to start"}
          </span>
        </Tile>
        <Tile href={`${c}/account`} label="My bill" testid="tile-bill">
          <b
            className={`num truncate text-[1.375rem] leading-none font-semibold tracking-tight ${balance > 0 && account.status.overdueDues > 0 ? "text-red-700" : ""}`}
          >
            {formatMoney(Math.abs(balance))}
          </b>
          <span className={`text-sm ${balance > 0 && account.status.overdueDues > 0 ? "font-medium text-red-700" : "text-muted"}`}>
            {balance > 0 ? (account.status.overdueDues > 0 ? "Overdue" : "Due") : balance < 0 ? "In credit" : "Paid up"}
          </span>
        </Tile>
      </div>

      {/* Competitions: the ones I'm in first, then what's coming. */}
      <Panel title="Competitions" href={`${c}/competitions`} testid="home-comps">
        {compRows.length ? (
          compRows.map((comp) => {
            const st = myComp.get(comp.id);
            return (
              <Link key={comp.id} href={`${c}/competitions/${comp.id}`} className="row">
                <DateBadge date={comp.play_date} />
                <span className="min-w-0 flex-1 truncate font-medium">{comp.name}</span>
                {st === "entered" ? (
                  <span className="pill">Entered</span>
                ) : st === "waitlist" ? (
                  <span className="pill">Waiting list</span>
                ) : comp.entries_open && !comp.draw_published ? (
                  <span className="text-sm font-semibold text-brand">Enter</span>
                ) : (
                  <Icon name="chevron" className="chev size-4" />
                )}
              </Link>
            );
          })
        ) : (
          <p className="px-4 py-4 text-sm text-muted">None coming up.</p>
        )}
      </Panel>

      <Panel title="Events" href={`${c}/events`} testid="home-events">
        {events.length ? (
          events.slice(0, 2).map((e) => (
            <Link key={e.id} href={`${c}/events/${e.id}`} className="row">
              <DateBadge date={e.event_date} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{e.title}</span>
                <span className="num block text-xs text-muted">
                  {[e.start_time && formatTime(e.start_time), e.venue].filter(Boolean).join(" · ")}
                </span>
              </span>
              {going.has(e.id) ? <span className="pill">Going</span> : <Icon name="chevron" className="chev size-4" />}
            </Link>
          ))
        ) : (
          <p className="px-4 py-4 text-sm text-muted">None coming up.</p>
        )}
      </Panel>

      {notices.length > 0 && (
        <Panel title="Notices" href={`${c}/club/notices`} testid="home-notices">
          {notices.slice(0, 2).map((n) => (
            <Link key={n.id} href={`${c}/club/notices`} className="row">
              <Icon name="bell" className="size-[1.125rem] shrink-0 text-brand" />
              <span className="min-w-0 flex-1 truncate">{n.title}</span>
            </Link>
          ))}
        </Panel>
      )}

    </div>
  );
}

/** A half-width summary card. */
function Tile({ href, label, testid, children }: { href: string; label: string; testid: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="card flex min-h-[7.5rem] flex-col justify-between gap-2 p-4 transition active:scale-[0.98]" data-testid={testid}>
      <span className="eyebrow text-muted">{label}</span>
      <span className="flex min-w-0 flex-col gap-1.5">{children}</span>
    </Link>
  );
}

/**
 * Weather on the course, beside the handicap: an animated picture of the sky now, the temperature and conditions,
 * humidity and wind, then the next three 3-hour marks. Tap for the full forecast.
 */
function WeatherTile({ href, weather, altitude, timeZone }: { href: string; weather: CourseWeather | null; altitude: number | null; timeZone: string }) {
  if (!weather) {
    return (
      <Tile href={href} label="Weather" testid="home-weather">
        <span className="text-sm text-muted">{altitude != null ? `Altitude about ${altitude} m` : "Forecast not available"}</span>
      </Tile>
    );
  }
  const w = weather.now;
  const later = nextHours(weather.series, Date.now(), timeZone);
  const kind = skyKind(w.symbol || w.sky);
  const night = isNight(w.symbol, w.at, timeZone);
  const scene = skyScene(kind, night);
  const dark = scene === "night" || scene === "thunder";
  const soft = dark ? "text-white/75" : "text-ink-soft";
  return (
    <Link
      href={href}
      className={`wx-card wx-${scene} relative flex min-h-[7.5rem] flex-col gap-2 overflow-hidden rounded-[var(--radius-card)] p-4 shadow-[var(--shadow-card)] transition active:scale-[0.98] ${dark ? "text-white" : "text-ink"}`}
      data-testid="home-weather"
      data-scene={scene}
    >
      <SkyScene scene={scene} />
      <span className="relative flex items-start justify-between gap-1">
        <span className="min-w-0">
          <span className={`eyebrow block ${soft}`}>Weather</span>
          <b className="num mt-1.5 block text-[1.75rem] leading-none font-semibold tracking-tight">{w.temp}°</b>
        </span>
        <WeatherIcon kind={kind} night={night} className="-mt-1 -mr-1 size-12 shrink-0 drop-shadow-sm" />
      </span>
      <span className="relative truncate text-sm font-semibold">{w.sky}</span>
      <span className={`num relative -mt-1 flex items-center gap-2 text-xs font-medium ${soft}`}>
        <span className="inline-flex items-center gap-0.5">
          <Icon name="drop" className="size-3" />
          {w.humidity}%
        </span>
        <span className="inline-flex items-center gap-0.5 truncate">
          <Icon name="wind" className="size-3" />
          {feltMph(w.windKmh)} mph
        </span>
      </span>
      {later.length > 0 && (
        <span className={`num relative mt-auto grid grid-cols-3 border-t pt-2 text-center ${dark ? "border-white/20" : "border-black/10"}`} data-testid="weather-later">
          {later.map((p) => (
            <span key={p.t} className="flex flex-col items-center leading-tight">
              <span className={`text-[0.6875rem] font-medium whitespace-nowrap ${soft}`}>{p.label}</span>
              <WeatherIcon kind={skyKind(p.symbol || p.sky)} night={isNight(p.symbol, p.t, timeZone)} still className="my-0.5 size-5" />
              <span className="text-xs font-semibold">{p.temp}°</span>
            </span>
          ))}
        </span>
      )}
    </Link>
  );
}

type Scene = "sunny" | "partly" | "cloudy" | "rain" | "thunder" | "fog" | "night";

/** Which moving sky sits behind the weather card: clear, part-cloudy and cloudy skies after dark all show the night sky. */
function skyScene(kind: ReturnType<typeof skyKind>, night: boolean): Scene {
  if (night && (kind === "clear" || kind === "partly" || kind === "cloudy")) return "night";
  return kind === "clear" ? "sunny" : kind;
}

/** The animated background layers for each sky (styles in globals.css under .wx-card). Decorative only. */
function SkyScene({ scene }: { scene: Scene }) {
  const layers: Record<Scene, string[]> = {
    sunny: ["wx-l-sunglow", "wx-l-rays"],
    partly: ["wx-l-sunglow", "wx-l-cloud a", "wx-l-cloud b"],
    cloudy: ["wx-l-cloud a", "wx-l-cloud b", "wx-l-cloud c"],
    rain: ["wx-l-cloud a", "wx-l-rain"],
    thunder: ["wx-l-rain", "wx-l-flash"],
    fog: ["wx-l-mist a", "wx-l-mist b", "wx-l-mist c"],
    night: ["wx-l-stars a", "wx-l-stars b", "wx-l-moonglow"],
  };
  return (
    <span aria-hidden="true" className="wx-scene">
      {layers[scene].map((c) => (
        <span key={c} className={c} />
      ))}
    </span>
  );
}

/** A full-width card with a title and a few rows; the title opens the full list. */
function Panel({ title, href, testid, children }: { title: string; href: string; testid: string; children: React.ReactNode }) {
  return (
    <section className="list" data-testid={testid}>
      <Link href={href} className="flex min-h-12 items-center justify-between px-4 pt-3 pb-1">
        <span className="eyebrow text-muted">{title}</span>
        <span className="flex items-center gap-0.5 text-sm font-semibold text-brand">
          All <Icon name="chevron" className="size-4" />
        </span>
      </Link>
      {children}
    </section>
  );
}

/** Day and month stacked, like a calendar leaf. */
function DateBadge({ date }: { date: string }) {
  const d = new Date(`${date}T00:00:00Z`);
  return (
    <span className="flex size-11 shrink-0 flex-col items-center justify-center rounded-[var(--radius-chip)] bg-brand-soft leading-none text-brand">
      <span className="num text-base font-semibold">{d.getUTCDate()}</span>
      <span className="mt-0.5 text-[0.625rem] font-semibold tracking-wide uppercase">{d.toLocaleString("en-IN", { month: "short", timeZone: "UTC" })}</span>
    </span>
  );
}

/**
 * The handicap now, the change over the updates shown, and one dot per update joined by a faint
 * line (latest dot larger). Under it: where it started and where it is now. Lower is better.
 */
function HandicapTrail({ now, trail }: { now: number | null; trail: TrailPoint[] }) {
  const first = trail[0];
  const change = trail.length > 1 && now != null ? Math.round((now - first.v) * 10) / 10 : 0;
  const figure = (
    <span className="flex items-baseline gap-2">
      <b className="num text-[1.75rem] leading-none font-semibold tracking-tight">{formatIndex(now)}</b>
      {change !== 0 && (
        <span className={`num text-sm font-semibold ${change < 0 ? "text-brand" : "text-red-600"}`}>
          {change < 0 ? "↓" : "↑"} {Math.abs(change).toFixed(1)}
        </span>
      )}
    </span>
  );
  if (trail.length < 2) {
    return (
      <>
        {figure}
        <span className="text-xs text-muted">{now == null ? "No rounds yet" : "Trend after your next round"}</span>
      </>
    );
  }
  const w = 100;
  const h = 26;
  const vs = trail.map((p) => p.v);
  const lo = Math.min(...vs);
  const span = Math.max(...vs) - lo || 1;
  const xy = vs.map((v, i) => [4 + (i / (vs.length - 1)) * (w - 8), 4 + ((Math.max(...vs) - v) / span) * (h - 8)] as const);
  const month = new Date(`${first.on.slice(0, 10)}T00:00:00Z`).toLocaleString("en-IN", { month: "short", timeZone: "UTC" });
  return (
    <>
      {figure}
      <span className="relative block h-[1.625rem] w-full text-brand" role="img" aria-label="Handicap trend">
        <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="absolute inset-0 size-full">
          <polyline points={xy.map(([x, y]) => `${x},${y}`).join(" ")} fill="none" stroke="currentColor" strokeOpacity="0.3" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        </svg>
        {xy.map(([x, y], i) => (
          <span
            key={i}
            className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-current ${i === xy.length - 1 ? "size-2.5" : "size-1.5 opacity-55"}`}
            style={{ left: `${x}%`, top: `${(y / h) * 100}%` }}
          />
        ))}
      </span>
      <span className="num flex justify-between text-[0.6875rem] text-muted">
        <span>
          {formatIndex(first.v)} in {month}
        </span>
        <span>{formatIndex(now)} now</span>
      </span>
    </>
  );
}

/** The course's typical height above sea level, from its height grid (metres, rounded to 5). */
function medianHeight(g: { h: number[] } | null): number | null {
  if (!g?.h.length) return null;
  const s = [...g.h].sort((a, b) => a - b);
  return Math.round(s[Math.floor(s.length / 2)] / 5) * 5;
}
