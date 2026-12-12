import Link from "next/link";
import { requireMember } from "@/lib/data";
import { can } from "@/lib/permissions";
import { listCompetitions, rupees, type Competition } from "@/lib/tournaments";
import { formatName } from "@/lib/tournament";
import { formatDate } from "@/lib/time";
import { db } from "@/lib/db";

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

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="flex items-start justify-between gap-3">
        <h1 className="text-xl font-semibold">Competitions</h1>
        {staff && <Link href={`/${slug}/competitions/new`} className="btn">New competition</Link>}
      </div>

      <Section title="Coming up" empty="No competitions coming up yet.">
        {upcoming.map((c) => (
          <Row key={c.id} slug={slug} c={c} today={now.date} status={myStatus.get(c.id)} />
        ))}
      </Section>

      {staff && unfinished.length > 0 && (
        <Section title="Waiting for results">
          {unfinished.map((c) => (
            <Row key={c.id} slug={slug} c={c} today={now.date} status={myStatus.get(c.id)} />
          ))}
        </Section>
      )}

      {past.length > 0 && (
        <Section title="Results">
          {past.map((c) => (
            <Row key={c.id} slug={slug} c={c} today={now.date} status={myStatus.get(c.id)} />
          ))}
        </Section>
      )}
    </div>
  );
}

function Section({ title, empty, children }: { title: string; empty?: string; children: React.ReactNode[] }) {
  return (
    <section>
      <h2 className="font-semibold">{title}</h2>
      {children.length ? (
        <ul className="card mt-2 divide-y divide-neutral-100">{children}</ul>
      ) : (
        <p className="mt-1 text-sm text-neutral-500">{empty}</p>
      )}
    </section>
  );
}

function Row({ slug, c, today, status }: { slug: string; c: Competition; today: string; status?: string }) {
  const tag = c.results_published
    ? "Results"
    : c.play_date === today
      ? "Today"
      : c.draw_published
        ? "Draw out"
        : c.entries_open
          ? "Entries open"
          : "Entries closed";
  return (
    <li>
      <Link href={`/${slug}/competitions/${c.id}`} className="flex items-center justify-between gap-3 p-3">
        <div>
          <div className="font-medium">{c.name}</div>
          <div className="text-sm text-neutral-500">
            {formatDate(c.play_date, "long")} · {formatName(c.format, c.scoring, c.team_size)}
            {c.entry_fee > 0 && ` · ${rupees(c.entry_fee)}`}
            {c.open && " · Open to visitors"}
          </div>
        </div>
        <div className="shrink-0 text-right text-xs">
          <div className={tag === "Today" || tag === "Entries open" ? "font-medium text-brand" : "text-neutral-500"}>{tag}</div>
          {status && <div className="mt-0.5 text-green-700">{status === "waitlist" ? "On waiting list" : "You're in"}</div>}
        </div>
      </Link>
    </li>
  );
}
