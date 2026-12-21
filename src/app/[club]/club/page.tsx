import Link from "@/components/ui/Link";
import { LinkRow, RowGroup } from "@/components/ui/Rows";
import Icon, { type IconName } from "@/components/ui/Icon";
import { coachOf, listNotices, requireClubUser } from "@/lib/extras-data";
import { sortNotices } from "@/lib/extras";
import { upcomingEvents } from "@/lib/events-data";
import { openGames } from "@/lib/games-data";
import { latestPaperResults } from "@/lib/tournaments";
import { topOfSections } from "@/lib/paper";
import { dayBlocks, dayBookings } from "@/lib/data";
import { reservedAt, reservedTimes } from "@/lib/booking-data";
import { weekdayOf } from "@/lib/booking";
import { bookableDates, blockFor, minutesUntil, slotTimes } from "@/lib/rules";
import { formatDate, formatTime } from "@/lib/time";
import type { Member } from "@/lib/data";
import type { PaperSection } from "@/lib/tournaments";
import type { Club } from "@/lib/data";
type ClubNow = ReturnType<typeof import("@/lib/time").clubNow>;

export default async function ClubHub({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const u = await requireClubUser(slug);
  const { club, member, visitor, now, extras } = u;
  const [coach, notices] = await Promise.all([coachOf(club.id, u), member ? listNotices(club.id) : []]);
  const live = sortNotices(notices, now.date);
  const base = `/${slug}/club`;

  const rows: { href: string; title: string; icon: IconName; badge?: number; show: boolean }[] = [
    { href: `/${slug}/tee-times`, title: "Book a tee time", icon: "book", show: !!member },
    { href: `/${slug}/events`, title: "Events", icon: "calendar", show: !!member },
    { href: `/${slug}/games`, title: "Find a game", icon: "people", show: !!member },
    { href: "/notices", title: "Notices", icon: "bell", badge: live.length, show: !!member },
    { href: `/${slug}/leagues`, title: "Order of merit", icon: "chart", show: !!member },
    { href: `/${slug}/directory`, title: "Members", icon: "search", show: !!member },
    { href: "/lessons", title: "Lessons", icon: "lessons", show: true },
    { href: "/academy", title: "Academy", icon: "academy", show: true },
    { href: "/range", title: "Driving range", icon: "target", show: !!member && extras.range.bays > 0 },
    { href: "/payments", title: "Payments", icon: "pay", show: !!visitor },
    { href: "/coach", title: "My coaching", icon: "flag", show: !!coach },
  ];

  if (member) return <MemberClub slug={slug} club={club} member={member} now={now} notices={live} coach={!!coach} range={extras.range.bays > 0} />;

  return (
    <div className="rise mx-auto max-w-lg">
      <h1>{visitor ? `Welcome, ${visitor.name.split(" ")[0]}` : "Club"}</h1>
      <div className="mt-5">
        <RowGroup>
          {rows
            .filter((r) => r.show)
            .map((r) => (
              <LinkRow
                key={r.href}
                href={r.href.startsWith("/" + slug + "/") ? r.href : base + r.href}
                icon={r.icon}
                title={r.title}
                badge={r.badge || null}
              />
            ))}
        </RowGroup>
      </div>
    </div>
  );
}

/** The Club screen for members: booking on top, then live cards that show what's on, then the quieter links. */
async function MemberClub({
  slug,
  club,
  member,
  now,
  notices,
  coach,
  range,
}: {
  slug: string;
  club: Club;
  member: Member;
  now: ClubNow;
  notices: { id: string; title: string; body: string }[];
  coach: boolean;
  range: boolean;
}) {
  const c = `/${slug}`;
  const [free, games, events, latest] = await Promise.all([
    nextFreeTime(club, member, now),
    openGames(club.id, now.date),
    upcomingEvents(club.id, now.date),
    latestPaperResults(club.id),
  ]);
  const max = club.rules.maxPlayers;
  const game = games.find((g) => g.players.length < max && !g.players.some((p) => p.id === member.id)) ?? games[0];
  const event = events[0];
  const quiet: { href: string; title: string; icon: IconName }[] = [
    { href: `${c}/directory`, title: "Members", icon: "search" },
    { href: `${c}/club/lessons`, title: "Lessons", icon: "lessons" },
    { href: `${c}/club/academy`, title: "Academy", icon: "academy" },
    ...(range ? [{ href: `${c}/club/range`, title: "Range", icon: "target" as const }] : []),
    { href: `${c}/players`, title: "Handicaps", icon: "chart" },
    { href: `${c}/sponsor`, title: "Proposals", icon: "doc" },
    ...(coach ? [{ href: `${c}/club/coach`, title: "Coaching", icon: "flag" as const }] : []),
  ];

  return (
    <div className="rise mx-auto max-w-lg">
      <h1>Club</h1>
      <div className="mt-5 space-y-3">
        <Link href={`${c}/tee-times`} className="card-hero flex items-center gap-4 p-5" data-testid="club-book">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-white/15 ring-1 ring-white/25">
            <Icon name="book" className="size-6" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-lg font-semibold">Book a tee time</span>
            <span className="num block text-sm text-white/75">
              {free ? `Next free: ${free.date === now.date ? "today" : formatDate(free.date)}, ${formatTime(free.time)}` : "See the tee sheet"}
            </span>
          </span>
          <Icon name="chevron" className="size-5 shrink-0 text-white/70" />
        </Link>

        <Live title="Find a game" icon="people" href={`${c}/games`} testid="club-games">
          {game ? (
            <Link href={`${c}/games`} className="mt-2.5 flex items-center gap-3">
              <span className="min-w-0 flex-1">
                <span className="num block truncate font-semibold">
                  {game.play_date === now.date ? "Today" : formatDate(game.play_date)} · {formatTime(game.from_time)}
                  {game.note ? ` · ${game.note}` : ""}
                </span>
                <span className="block truncate text-sm text-muted">{game.players.map((p) => (p.id === member.id ? "You" : p.name)).join(", ")}</span>
              </span>
              <span className={`shrink-0 ${game.players.length >= max ? "text-sm text-muted" : "pill"}`}>
                {game.players.length >= max ? "Full" : `${max - game.players.length} ${max - game.players.length === 1 ? "place" : "places"}`}
              </span>
            </Link>
          ) : (
            <p className="mt-2 text-sm text-muted">Nobody is looking right now. Post a game and others can join.</p>
          )}
          {games.length > 1 && <p className="mt-2 text-xs text-muted">{games.length} games looking for players</p>}
        </Live>

        <Live title="Next event" icon="calendar" href={`${c}/events`} testid="club-event">
          {event ? (
            <Link href={`${c}/events/${event.id}`} className="mt-2.5 flex items-center gap-3">
              <DateBadge date={event.event_date} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{event.title}</span>
                <span className="num block truncate text-sm text-muted">
                  {[
                    event.start_time && formatTime(event.start_time),
                    event.venue,
                    event.capacity > 0 && `${Math.max(0, event.capacity - event.taken)} places left`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </span>
            </Link>
          ) : (
            <p className="mt-2 text-sm text-muted">Nothing on the calendar yet.</p>
          )}
        </Live>

        {latest && (
          <Live title="Latest results" icon="trophy" href={`${c}/competitions/${latest.id}`} testid="club-results">
            <Link href={`${c}/competitions/${latest.id}`} className="mt-2 block">
              <span className="block truncate font-semibold">{latest.name}</span>
              <span className="num block text-sm text-muted">{formatDate(latest.play_date)}</span>
            </Link>
            {topOfSections(latest.sections).map((s) => (
              <div key={s.title} className="mt-3">
                <p className="eyebrow text-muted">{s.title}</p>
                <ol className="mt-1">
                  {s.rows.map((r, i) => (
                    <li key={`${i}${r.name}`} className={`flex items-center gap-3 py-1 ${r.member_id && r.member_id === member.id ? "font-semibold text-brand" : ""}`}>
                      <span className="num w-6 shrink-0 text-xs text-muted">{r.place}</span>
                      <span className="min-w-0 flex-1 truncate">{r.member_id === member.id ? "You" : r.name}</span>
                      <span className="num shrink-0 text-sm">{score(r)}</span>
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </Live>
        )}

        <div className="grid grid-cols-1 gap-3">
          <Link href={`${c}/club/notices`} className="card flex min-h-[8.5rem] flex-col gap-1.5 p-4" data-testid="club-notices">
            <span className="flex items-center gap-2">
              <Icon name="bell" className="size-4 shrink-0 text-brand" />
              <span className="eyebrow truncate text-muted">Notices</span>
              {notices.length > 1 && <span className="pill ml-auto">{notices.length}</span>}
            </span>
            {notices[0] ? (
              <>
                <span className="mt-1 line-clamp-2 font-semibold">{notices[0].title}</span>
                <span className="line-clamp-2 text-sm text-muted">{notices[0].body}</span>
              </>
            ) : (
              <span className="mt-1 text-sm text-muted">No notices.</span>
            )}
          </Link>
        </div>

        <nav aria-label="More" className={`grid gap-2 ${quiet.length % 3 === 0 ? "grid-cols-3" : quiet.length === 5 ? "grid-cols-5" : "grid-cols-4"}`}>
          {quiet.map((q) => (
            <Link key={q.href} href={q.href} className="card flex flex-col items-center gap-1.5 px-1 py-3 text-center transition active:scale-[0.97]">
              <Icon name={q.icon} className="size-6 text-brand" />
              <span className="text-xs leading-tight font-medium">{q.title}</span>
            </Link>
          ))}
        </nav>
      </div>
    </div>
  );
}

/** A full-width live card: a small titled header with "All", then the content. */
function Live({ title, icon, href, testid, children }: { title: string; icon: IconName; href: string; testid: string; children: React.ReactNode }) {
  return (
    <section className="card p-4" data-testid={testid}>
      <Link href={href} className="-my-1 flex min-h-8 items-center gap-2">
        <Icon name={icon} className="size-4 shrink-0 text-brand" />
        <span className="eyebrow text-muted">{title}</span>
        <span className="ml-auto flex items-center text-sm font-semibold text-brand">
          All <Icon name="chevron" className="size-4" />
        </span>
      </Link>
      {children}
    </section>
  );
}

function DateBadge({ date }: { date: string }) {
  const d = new Date(`${date}T00:00:00Z`);
  return (
    <span className="flex size-11 shrink-0 flex-col items-center justify-center rounded-[var(--radius-chip)] bg-brand-soft leading-none text-brand">
      <span className="num text-base font-semibold">{d.getUTCDate()}</span>
      <span className="mt-0.5 text-[0.625rem] font-semibold tracking-wide uppercase">{d.toLocaleString("en-IN", { month: "short", timeZone: "UTC" })}</span>
    </span>
  );
}

/** Stableford points if the sheet has them, else net, else gross. */
const score = (r: PaperSection["rows"][number]) =>
  r.points != null ? `${r.points} pts` : r.net != null ? `Net ${r.net}` : r.gross != null ? `${r.gross}` : "";

/** The first tee time the member could book, looking at today and the next day (any start hole). */
async function nextFreeTime(club: Club, member: Member, now: ClubNow): Promise<{ date: string; time: string } | null> {
  const { rules } = club;
  for (const date of bookableDates(rules, now, member.category).slice(0, 2)) {
    const [bookings, blocks, reserved] = await Promise.all([dayBookings(club.id, date), dayBlocks(club.id, date), reservedTimes(club.id, weekdayOf(date))]);
    const taken = new Set(bookings.map((b) => `${b.tee_time}|${b.start_tee}`));
    for (const time of slotTimes(rules, date)) {
      if (minutesUntil(now, date, time) <= 0) continue;
      for (const tee of rules.startTees) {
        const res = reservedAt(reserved, date, time, tee);
        if (!taken.has(`${time}|${tee}`) && !blockFor(blocks, time, tee) && !(res && !res.member_ids.includes(member.id))) return { date, time };
      }
    }
  }
  return null;
}
