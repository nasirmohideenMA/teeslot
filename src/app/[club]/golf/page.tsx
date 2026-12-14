import Icon from "@/components/ui/Icon";
import Link from "next/link";
import { myBookings, requireMember } from "@/lib/data";
import { minutesUntil } from "@/lib/rules";
import { formatDate, formatTime } from "@/lib/time";
import { handicapOf, roundsOf, roundsToAccept, roundsToConfirm, teeMap, teeSets } from "@/lib/scores";
import { formatIndex, stats } from "@/lib/handicap";
import { carryOn, trend, toParText } from "@/lib/play";
import { roundTotals } from "@/lib/card-score";
import { activeGroupId, liveCard } from "@/lib/play-data";
import { listCompetitions } from "@/lib/tournaments";
import { accountOf, getAccount } from "@/lib/ledger";
import { formatMoney } from "@/lib/billing";
import { db } from "@/lib/db";
import PlayHero from "@/components/play/PlayHero";

/** My golf: a short summary of the member's golf, with Play at the top. */
export default async function MyGolf({
  params,
  searchParams,
}: {
  params: Promise<{ club: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  const slug = (await params).club;
  const { saved } = await searchParams;
  const { club, member, now } = await requireMember(slug);
  const tees = await teeMap(club.id);
  const [history, mine, toConfirm, bookings, comps, entries, account, active, groupId, toAccept] = await Promise.all([
    handicapOf(club.id, member.id, tees),
    roundsOf(club.id, member.id),
    roundsToConfirm(club.id, member.id),
    myBookings(club.id, member.id, now.date),
    listCompetitions(club.id),
    db()`select competition_id, status from comp_entries where member_id = ${member.id} and status <> 'withdrawn'`,
    getAccount(club, accountOf(member), now.date),
    teeSets(club.id),
    activeGroupId(club.id, member.id, now.date),
    roundsToAccept(club.id, member.id),
  ]);
  const card = groupId ? await liveCard(club.id, groupId) : null;
  const playing = card ? carryOn(card, member.id, (tees.get(card.teeId) ?? active[0])?.par ?? null) : null;
  const st = stats(history.rounds, tees);
  const way = trend(history.rounds.map((r) => r.indexAfter));
  const upcoming = bookings.filter((b) => minutesUntil(now, b.play_date, b.tee_time) > -240);
  const next = upcoming[0];
  const last = mine[0];
  const lastTee = last ? tees.get(last.tee_set_id) : undefined;
  const lastPar = last && lastTee ? (last.holes === 18 ? lastTee.par : lastTee.par.slice(last.start_hole - 1, last.start_hole + 8)).reduce((a, b) => a + b, 0) : null;
  const lastGross = last ? last.scores.reduce((a, b) => a + b, 0) : 0;
  const lastNet = last && lastTee ? roundTotals(last, lastTee, history) : null;
  const myComp = new Map(entries.map((e) => [e.competition_id as string, e.status as string]));
  const comp = comps.find((c) => !c.results_published && c.play_date >= now.date);
  const compStatus = comp ? myComp.get(comp.id) : undefined;
  const balance = account.status.balance;

  return (
    <div className="rise mx-auto max-w-lg space-y-4">
      {saved && (
        <p className="rounded-xl bg-brand-soft p-3 text-sm text-brand-dark">Round sent. It counts once each player accepts their score and a partner confirms it.</p>
      )}
      <PlayHero slug={slug} active={playing} />

      {toAccept.length > 0 && (
        <Link href={`/${slug}/scores/${toAccept[0].id}`} className="note-warn flex min-h-12 items-center justify-between gap-3 font-medium" data-testid="to-accept">
          <span>Check your score from {toAccept[0].played_on === now.date ? "today" : "your last round"}: {toAccept[0].scores.reduce((a, b) => a + b, 0)}</span>
          <Icon name="chevron" className="size-4 shrink-0" />
        </Link>
      )}
      {toConfirm.length > 0 && (
        <Link href={`/${slug}/scores`} className="note-warn flex min-h-12 items-center justify-between gap-3 font-medium" data-testid="to-confirm">
          <span>
            Confirm {toConfirm.length === 1 ? `${toConfirm[0].member_name}'s score` : `${toConfirm.length} partners' scores`}
          </span>
          <Icon name="chevron" className="size-4 shrink-0" />
        </Link>
      )}

      <Link href={`/${slug}/scores`} className="card grid grid-cols-4 divide-x divide-line/70 text-center" data-testid="golf-numbers">
        <Number label="Handicap" value={formatIndex(history.index)} extra={way === "down" ? "↓" : way === "up" ? "↑" : undefined} good={way === "down"} />
        <Number label="Rounds" value={String(st.rounds)} />
        <Number label="Average" value={st.average18 != null ? String(Math.round(st.average18)) : "–"} />
        <Number label="Best" value={st.best18 ? String(st.best18.gross) : "–"} />
      </Link>

      <section>
        <h2 className="section-title !mt-2">Next tee time</h2>
        {next ? (
          <Link href={`/${slug}/bookings/${next.id}`} className="card flex items-center justify-between gap-3 p-4" data-testid="next-tee">
            <span className="min-w-0">
              <span className="block text-sm text-muted">{next.play_date === now.date ? "Today" : formatDate(next.play_date, "long")}</span>
              <span className="num block text-lg font-semibold">{formatTime(next.tee_time)} · Hole {next.start_tee}</span>
              <span className="block truncate text-sm text-muted">
                {next.players.filter((p) => p.member_id !== member.id).map((p) => p.name).join(", ") || "Just you"}
              </span>
            </span>
            <Icon name="chevron" className="chev size-4" />
          </Link>
        ) : (
          <div className="card flex items-center justify-between gap-3 p-4">
            <span className="text-muted">No tee time booked</span>
            <Link href={`/${slug}`} className="btn-quiet">Book</Link>
          </div>
        )}
        {upcoming.length > 1 && (
          <Link href={`/${slug}/bookings`} className="btn-ghost mt-1 -ml-2">
            {upcoming.length - 1} more booked
          </Link>
        )}
      </section>

      <section>
        <h2 className="section-title !mt-2">Last round</h2>
        {last ? (
          <Link href={`/${slug}/scores/${last.id}`} className="card flex items-center justify-between gap-3 p-4" data-testid="last-round">
            <span className="min-w-0">
              <span className="block text-sm text-muted">
                {formatDate(last.played_on, "long")} · {last.holes === 18 ? "18 holes" : last.start_hole === 10 ? "Back 9" : "Front 9"}
              </span>
              <span className="num block text-lg font-semibold">
                {lastGross}
                {lastPar != null && <span className="ml-1 text-base font-normal text-muted">({toParText(lastGross - lastPar)})</span>}
              </span>
              {lastNet?.net != null && (
                <span className="block text-sm text-muted" data-testid="last-net">
                  Net {lastNet.net} · {lastNet.points} pts
                </span>
              )}
              {last.status !== "confirmed" && (
                <span className="text-sm text-amber-700">{last.status === "pending" ? (last.marker_name ? `Waiting for a partner to confirm` : "Waiting for the secretary to approve") : "Not confirmed"}</span>
              )}
            </span>
            <span className="flex shrink-0 items-center gap-0.5 text-sm font-semibold text-brand">Card <Icon name="chevron" className="size-4" /></span>
          </Link>
        ) : (
          <p className="empty py-6">No rounds yet. Tap Play when you&apos;re on the first tee.</p>
        )}
      </section>

      <section>
        <h2 className="section-title !mt-2">Next competition</h2>
        {comp ? (
          <Link href={`/${slug}/competitions/${comp.id}`} className="card flex items-center justify-between gap-3 p-4" data-testid="next-comp">
            <span className="min-w-0">
              <span className="block text-sm text-muted">{formatDate(comp.play_date, "long")}</span>
              <span className="block truncate font-semibold">{comp.name}</span>
            </span>
            {compStatus === "entered" ? (
              <span className="pill">Entered</span>
            ) : compStatus === "waitlist" ? (
              <span className="pill">Waiting list</span>
            ) : comp.entries_open && !comp.draw_published ? (
              <span className="btn btn-sm shrink-0">Enter</span>
            ) : (
              <Icon name="chevron" className="chev size-4" />
            )}
          </Link>
        ) : (
          <p className="empty py-6">None coming up.</p>
        )}
      </section>

      <Link href={`/${slug}/account`} className="card flex items-center justify-between gap-3 p-4" data-testid="bill">
        <span className="font-medium">My bill</span>
        <span className={"num ml-auto " + (balance > 0 ? (account.status.overdueDues > 0 ? "font-semibold text-red-700" : "font-semibold") : "text-muted")}>
          {balance > 0 ? `${formatMoney(balance)} due` : balance < 0 ? `${formatMoney(-balance)} credit` : "Paid up"}
        </span>
        <Icon name="chevron" className="chev -ml-1 size-4" />
      </Link>

      <Link href={`/${slug}/bag`} className="card flex items-center justify-between gap-3 p-4" data-testid="my-bag">
        <span className="font-medium">My bag</span>
        <span className="ml-auto text-sm text-muted">Clubs for suggestions</span>
        <Icon name="chevron" className="chev -ml-1 size-4" />
      </Link>
    </div>
  );
}

function Number({ label, value, extra, good }: { label: string; value: string; extra?: string; good?: boolean }) {
  return (
    <div className="px-1 py-4">
      <div className="num text-[1.625rem] leading-none font-semibold tracking-tight">
        {value}
        {extra && <span className={`ml-0.5 text-base ${good ? "text-brand" : "text-red-600"}`}>{extra}</span>}
      </div>
      <div className="mt-1.5 text-xs text-muted">{label}</div>
    </div>
  );
}
