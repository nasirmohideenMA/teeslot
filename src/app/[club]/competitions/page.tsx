import Link from "next/link";
import { requireMember } from "@/lib/data";
import { can } from "@/lib/permissions";
import { listCompetitions, rupees, type Competition } from "@/lib/tournaments";
import { formatName } from "@/lib/tournament";
import { formatDate } from "@/lib/time";
import { db } from "@/lib/db";
import Icon from "@/components/ui/Icon";

export default async function CompetitionsPage({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const { club, member, now } = await requireMember(slug);
  const staff = can(member, "tournaments");
  const [all, mine] = await Promise.all([
    listCompetitions(club.id),
    db()`select competition_id, status from comp_entries where member_id = ${member.id} and status <> 'withdrawn'`,
  ]);
  const myStatus = new Map(mine.map((r) => [r.competition_id as string, r.status as string]));
  const upcoming = all.filter((c) => !c.results_published && c.play_date >= now.date);
  const unfinished = all.filter((c) => !c.results_published && c.play_date < now.date);
  const past = all.filter((c) => c.results_published).reverse();

  const [featured, ...later] = upcoming;

  return (
    <div className="mx-auto max-w-2xl">
      <div className="flex items-center justify-between gap-3">
        <h1>Competitions</h1>
        {staff && (
          <Link href={`/${slug}/competitions/new`} className="btn">
            <Icon name="plus" className="size-5" />
            New
          </Link>
        )}
      </div>

      <h2 className="section-title">Coming up</h2>
      {featured ? (
        <Featured slug={slug} c={featured} today={now.date} status={myStatus.get(featured.id)} />
      ) : (
        <p className="card p-5 text-center text-sm text-muted">No competitions coming up yet.</p>
      )}
      {later.length > 0 && (
        <ul className="list mt-3">
          {later.map((c) => (
            <Row key={c.id} slug={slug} c={c} today={now.date} status={myStatus.get(c.id)} />
          ))}
        </ul>
      )}

      {staff && unfinished.length > 0 && (
        <>
          <h2 className="section-title">Waiting for results</h2>
          <ul className="list">
            {unfinished.map((c) => (
              <Row key={c.id} slug={slug} c={c} today={now.date} status={myStatus.get(c.id)} />
            ))}
          </ul>
        </>
      )}

      {past.length > 0 && (
        <>
          <h2 className="section-title">Results</h2>
          <ul className="list">
            {past.map((c) => (
              <Row key={c.id} slug={slug} c={c} today={now.date} status={myStatus.get(c.id)} />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function tagFor(c: Competition, today: string) {
  return c.results_published
    ? "Results"
    : c.play_date === today
      ? "Today"
      : c.draw_published
        ? "Draw out"
        : c.entries_open
          ? "Entries open"
          : "Entries closed";
}

function meta(c: Competition) {
  return [formatName(c.format, c.scoring, c.team_size), c.entry_fee > 0 && rupees(c.entry_fee), c.open && "Open to visitors"]
    .filter(Boolean)
    .join(" · ");
}

function mineText(status?: string) {
  return status ? (status === "waitlist" ? "On waiting list" : "You're in") : null;
}

/** Calendar-style date block: day number over a short month. */
function DateBlock({ date, strong }: { date: string; strong?: boolean }) {
  const [, m, d] = date.split("-").map(Number);
  const month = new Date(2000, m - 1, 1).toLocaleString("en-IN", { month: "short" });
  return (
    <div
      className={`flex size-12 shrink-0 flex-col items-center justify-center rounded-xl leading-none ${
        strong ? "bg-brand text-white" : "bg-brand-soft text-brand"
      }`}
    >
      <span className="text-lg font-semibold tabular-nums">{d}</span>
      <span className="mt-0.5 text-[10px] font-semibold tracking-wide uppercase">{month}</span>
    </div>
  );
}

/** The next competition, shown large at the top. */
function Featured({ slug, c, today, status }: { slug: string; c: Competition; today: string; status?: string }) {
  const tag = tagFor(c, today);
  const mineTag = mineText(status);
  return (
    <Link
      href={`/${slug}/competitions/${c.id}`}
      className="block overflow-hidden rounded-[var(--radius-card)] bg-brand text-white shadow-lg shadow-brand/15 transition-transform active:scale-[0.99]"
    >
      <div className="relative p-5">
        <Icon name="trophy" className="pointer-events-none absolute -top-3 -right-3 size-28 text-white/10" />
        <div className="flex flex-wrap gap-2">
          <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-xs font-semibold">{tag}</span>
          {mineTag && <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold text-brand">{mineTag}</span>}
        </div>
        <div className="mt-4 text-2xl leading-tight font-semibold tracking-tight">{c.name}</div>
        <div className="mt-1 text-sm text-white/80">{formatDate(c.play_date, "long")}</div>
      </div>
      <div className="flex items-center justify-between gap-3 border-t border-white/15 bg-black/10 px-5 py-3 text-sm">
        <span className="text-white/85">{meta(c)}</span>
        <Icon name="chevron" className="size-4 shrink-0" />
      </div>
    </Link>
  );
}

function Row({ slug, c, today, status }: { slug: string; c: Competition; today: string; status?: string }) {
  const tag = tagFor(c, today);
  const mineTag = mineText(status);
  const live = tag === "Today" || tag === "Entries open";
  return (
    <li>
      <Link href={`/${slug}/competitions/${c.id}`} className="row">
        <DateBlock date={c.play_date} strong={tag === "Today"} />
        <div className="min-w-0 flex-1">
          <div className="line-clamp-2 font-medium leading-snug">{c.name}</div>
          <div className="truncate text-sm text-muted">{meta(c)}</div>
          {(mineTag || tag) && (
            <div className="mt-1 flex flex-wrap gap-1.5">
              <span className={live ? "pill" : "inline-flex items-center rounded-full bg-neutral-100 px-2.5 py-0.5 text-xs font-medium text-neutral-600"}>
                {tag}
              </span>
              {mineTag && <span className="pill">{mineTag}</span>}
            </div>
          )}
        </div>
        <Icon name="chevron" className="chev size-4" />
      </Link>
    </li>
  );
}
