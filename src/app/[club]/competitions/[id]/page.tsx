import Link from "@/components/ui/Link";
import { notFound } from "next/navigation";
import { requireMember } from "@/lib/data";
import { can } from "@/lib/permissions";
import { compBoard, compGroups, compPrizes, getCompetition, rupees, type PaperSection } from "@/lib/tournaments";
import { enterCompetition, withdrawEntry } from "@/lib/tournament-actions";
import { formatName, ordinal, PRIZE_LABEL, viewsFor, VIEW_LABEL } from "@/lib/tournament";
import { formatDate, formatTime } from "@/lib/time";
import ActionButton from "@/components/competitions/ActionButton";
import Leaderboard, { scoreText } from "@/components/competitions/Leaderboard";
import Sponsor from "@/components/competitions/Sponsor";
import Icon, { type IconName } from "@/components/ui/Icon";

export default async function CompetitionPage({ params }: { params: Promise<{ club: string; id: string }> }) {
  const { club: slug, id } = await params;
  const { club, member, now } = await requireMember(slug);
  const comp = await getCompetition(club.id, id);
  if (!comp) notFound();
  const staff = can(member, "tournaments");
  const [{ tee, field, entries }, groups, prizes] = await Promise.all([compBoard(comp), compGroups(comp.id), compPrizes(comp.id)]);
  const mine = entries.find((e) => e.member_id === member.id && e.status !== "withdrawn");
  const myGroup = mine?.group_no != null ? groups.find((g) => g.group_no === mine.group_no) : undefined;
  const entered = entries.filter((e) => e.status === "entered");
  const waitlist = entries.filter((e) => e.status === "waitlist");
  const canEnter = comp.entries_open && !comp.draw_published && comp.play_date >= now.date;
  const [main, gross] = viewsFor(comp.format, comp.scoring);
  const scoring = comp.draw_published && !comp.results_published && comp.format !== "matchplay";
  const started = field.some((c) => c.result.thru > 0);
  const byId = new Map(entries.map((e) => [e.id, e]));
  const fieldById = new Map(field.map((c) => [c.id, c]));
  const base = `/${slug}/competitions/${comp.id}`;
  const paper = comp.results_published && comp.paper_results?.length ? comp.paper_results : null;

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Link href={`/${slug}/competitions`} className="inline-flex min-h-11 items-center text-sm text-muted">← Competitions</Link>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1>{comp.name}</h1>
          <p className="text-sm text-neutral-600">
            {formatDate(comp.play_date, "long")} · {formatName(comp.format, comp.scoring, comp.team_size)}
            {tee && ` · ${tee.name} tees`}
          </p>
        </div>
        {staff && <Link href={`${base}/manage`} className="btn-quiet shrink-0">Manage</Link>}
      </div>

      {(comp.sponsor_name || comp.has_logo) && <Sponsor base={base} name={comp.sponsor_name} logo={comp.has_logo} />}

      {!paper && (
      <dl className={`card grid ${comp.format === "matchplay" ? "grid-cols-2" : "grid-cols-3"} divide-x divide-line text-center`}>
        {/* Knockout matches are played at the players' own times. */}
        {comp.format !== "matchplay" && <Fact label={comp.shotgun ? "Shotgun" : "First tee"} value={formatTime(comp.start_time)} />}
        <Fact label="Entry" value={comp.entry_fee > 0 ? rupees(comp.entry_fee) : "Free"} />
        <Fact
          label={comp.results_published ? "Field" : comp.max_field && comp.entered >= comp.max_field ? "Full" : "Entered"}
          value={comp.max_field ? `${comp.entered}/${comp.max_field}` : String(comp.entered)}
        />
      </dl>
      )}
      <div className="space-y-1 px-1 text-sm text-muted">
        {comp.format !== "matchplay" && !paper && (
          <p>Handicap allowance {comp.format === "scramble" ? comp.team_allowances.join("/") + "%" : comp.allowance + "%"} of the {club.rules.handicapSource === "ghin" ? "GHIN index (club handicap if none)" : "club handicap"}</p>
        )}
        {comp.entry_fee > 0 && <p>The entry fee goes on your bill.{comp.waiting > 0 && ` ${comp.waiting} waiting.`}</p>}
        {!(comp.entry_fee > 0) && comp.waiting > 0 && <p>{comp.waiting} waiting.</p>}
        {comp.divisions.length > 0 && <p>Divisions: {comp.divisions.map((d) => `${d.name} (${d.min}-${d.max})`).join(", ")}</p>}
        {comp.notes && <p className="whitespace-pre-line text-ink">{comp.notes}</p>}
      </div>

      {/* Entering */}
      {!comp.results_published && (
        <div className="card p-4">
          {mine ? (
            <div className="space-y-2">
              <p className="flex items-start gap-2 font-medium text-brand">
                <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-brand text-white">
                  <svg viewBox="0 0 20 20" fill="currentColor" className="size-3.5" aria-hidden>
                    <path fillRule="evenodd" d="M16.7 5.3a1 1 0 0 1 0 1.4l-8 8a1 1 0 0 1-1.4 0l-4-4a1 1 0 1 1 1.4-1.4l3.3 3.3 7.3-7.3a1 1 0 0 1 1.4 0Z" clipRule="evenodd" />
                  </svg>
                </span>
                <span>
                {mine.status === "waitlist"
                  ? `You're on the waiting list (number ${waitlist.findIndex((e) => e.id === mine.id) + 1}). We'll message you if a place opens.`
                  : `You're entered.${mine.charge_id && comp.entry_fee > 0 ? ` The entry fee of ${rupees(comp.entry_fee)} is on your bill.` : ""}`}
                </span>
              </p>
              {myGroup && comp.draw_published && (
                <p className="rounded-xl bg-brand-soft p-3">
                  <span className="block text-xs font-semibold tracking-wide text-brand uppercase">{comp.shotgun ? "Shotgun start" : "Your tee time"}</span>
                  <span className="text-2xl font-semibold tracking-tight">{formatTime(myGroup.tee_time)}</span>
                  <span className="ml-2 text-muted">hole {myGroup.start_hole}</span>
                  <span className="mt-1 block text-sm text-neutral-600">
                    With {entered.filter((e) => e.group_no === mine.group_no && e.id !== mine.id).map((e) => e.name).join(", ") || "no one else yet"}
                  </span>
                </p>
              )}
              {scoring && myGroup && (
                <Link href={`${base}/score`} className="btn w-full text-lg">Enter our scores</Link>
              )}
              {canEnter && <ActionButton quiet action={withdrawEntry.bind(null, slug, mine.id)} label="Withdraw" confirm="Withdraw from this competition?" />}
            </div>
          ) : canEnter ? (
            <ActionButton action={enterCompetition.bind(null, slug, comp.id)} label={comp.max_field && comp.entered >= comp.max_field ? "Join the waiting list" : "Enter"} busyLabel="Entering…" className="[&>button]:w-full" />
          ) : (
            <p className="text-center text-sm text-muted">Entries are closed.</p>
          )}
        </div>
      )}

      {paper && <PaperResults sections={paper} me={member.id} />}

      {!paper && (comp.format === "matchplay" || started || comp.results_published || (staff && scoring)) && (
        <div className="list">
          {comp.format === "matchplay" ? (
            <LinkRow href={`${base}/bracket`} icon="trophy" label="See the bracket" />
          ) : (
            (started || comp.results_published) && (
              <LinkRow href={`${base}/leaderboard`} icon="chart" label={comp.results_published ? "Full results" : "Live leaderboard"} live={!comp.results_published} />
            )
          )}
          {staff && scoring && <LinkRow href={`${base}/score`} icon="flag" label="Enter scores for any group" />}
        </div>
      )}

      {/* Results */}
      {!paper && comp.results_published && comp.format !== "matchplay" && (
        <section className="space-y-3">
          <h2 className="section-title">Prize winners</h2>
          <ul className="list">
            {prizes.map((p) => {
              const w = p.winner_entry_id ? byId.get(p.winner_entry_id) : undefined;
              const c = p.winner_entry_id ? fieldById.get(p.winner_entry_id) : undefined;
              return (
                <li key={p.id} className="row justify-between text-sm">
                  <span className="flex items-center gap-2 text-muted">
                    {p.place === 1 && (p.kind === "gross" || p.kind === "net") ? (
                      <Icon name="trophy" className="size-4 shrink-0 text-amber-500" />
                    ) : (
                      <span className="size-4 shrink-0" />
                    )}
                    {PRIZE_LABEL[p.kind]}
                    {p.division && ` · Division ${p.division}`}
                    {(p.kind === "gross" || p.kind === "net") && p.place > 1 && ` · ${ordinal(p.place)}`}
                    {p.hole && ` · hole ${p.hole}`}
                  </span>
                  <span className="text-right font-semibold">
                    {c?.name ?? w?.name ?? "–"}
                    {c && (p.kind === "gross" || p.kind === "net") && (
                      <span className="ml-1 font-normal text-neutral-500">{scoreText(c, p.kind === "net" ? main : gross)}</span>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
          {(comp.divisions.length ? comp.divisions.map((d) => d.name) : [null]).map((d) => (
            <div key={d ?? "all"} className="card overflow-hidden">
              <h3 className="border-b border-line px-4 py-3 text-sm font-semibold">
                {VIEW_LABEL[main]}
                {d && ` · Division ${d}`}
              </h3>
              <Leaderboard field={field} view={main} division={d} highlight={mine ? [mine.id] : []} limit={10} />
            </div>
          ))}
        </section>
      )}

      {/* Draw */}
      {comp.draw_published && comp.format !== "matchplay" && !comp.results_published && (
        <section>
          <h2 className="section-title">Draw</h2>
          <ul className="list">
            {groups.map((g) => (
              <li key={g.id} className={`flex gap-4 px-4 py-3 text-sm ${g.group_no === mine?.group_no ? "bg-brand-soft" : ""}`}>
                <div className="w-20 shrink-0">
                  <div className="font-semibold whitespace-nowrap text-brand tabular-nums">{formatTime(g.tee_time)}</div>
                  <div className="text-xs text-muted">Hole {g.start_hole}</div>
                </div>
                <div className="min-w-0 flex-1 leading-relaxed">
                  {entered.filter((e) => e.group_no === g.group_no).map((e) => e.name).join(", ")}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Field */}
      {!comp.draw_published && entered.length > 0 && (
        <section>
          <h2 className="section-title">Entered ({entered.length})</h2>
          <p className="card p-4 text-sm leading-relaxed text-neutral-700">{entered.map((e) => e.name).join(", ")}</p>
        </section>
      )}
    </div>
  );
}

/** Results typed from the club's own sheet, one table per section (overall, each category, full field). */
function PaperResults({ sections, me }: { sections: PaperSection[]; me: string }) {
  return (
    <section className="space-y-3">
      <h2 className="section-title">Results</h2>
      {sections.map((s) => (
        <PaperTable key={s.title} s={s} me={me} />
      ))}
    </section>
  );
}

const PAPER_TOP = 10;

function PaperTable({ s, me }: { s: PaperSection; me: string }) {
  // Only the columns the sheet gives: a net stroke event has no points, a prize list may have no gross.
  const has = (k: "gross" | "net" | "points") => s.rows.some((r) => r[k] != null);
  const cols = (["gross", "net", "points"] as const).filter(has);
  const bold = cols.includes("points") ? "points" : "net";
  const label = { gross: "Gross", net: "Net", points: "Pts" };
  const mine = s.rows.findIndex((r) => r.member_id && r.member_id === me);
  const long = s.rows.length > PAPER_TOP + 2;
  const body = (rows: PaperSection["rows"]) => (
    <tbody>
      {rows.map((r, i) => (
        <tr key={`${i}${r.name}`} className={`border-t border-line ${r.member_id && r.member_id === me ? "bg-brand-soft" : ""}`}>
          <td className="py-2.5 pr-1 pl-4 align-top">
            {String(r.place).replace(/^T/, "") === "1" ? (
              <Icon name="trophy" className="size-4 text-amber-500" />
            ) : (
              <span className="text-xs text-muted tabular-nums">{r.place}</span>
            )}
          </td>
          <td className="px-2 py-2.5">
            <div className="font-medium">{r.name}</div>
            <div className="text-xs text-muted">{[r.hcp != null && `Hcp ${r.hcp}`, r.note].filter(Boolean).join(" · ")}</div>
          </td>
          {cols.map((c) => (
            <td key={c} className={`px-1 py-2.5 text-right tabular-nums ${c === bold ? "font-semibold" : "text-muted"}`}>
              {r[c] ?? "–"}
            </td>
          ))}
          {s.award && <td className="py-2.5 pr-4 pl-1 text-right tabular-nums">{r.award ?? ""}</td>}
        </tr>
      ))}
    </tbody>
  );
  const head = (
    <thead className="text-[11px] font-semibold tracking-wide text-muted uppercase">
      <tr>
        <th className="w-10 py-2 pr-1 pl-4 font-semibold">#</th>
        <th className="px-2 py-2 font-semibold">Player</th>
        {cols.map((c) => (
          <th key={c} className="w-12 px-1 py-2 text-right font-semibold">{label[c]}</th>
        ))}
        {s.award && <th className="w-14 py-2 pr-4 pl-1 text-right font-semibold">{s.award}</th>}
      </tr>
    </thead>
  );
  return (
    <div className="card overflow-x-auto">
      <h3 className="border-b border-line px-4 py-3 text-sm font-semibold">{s.title}</h3>
      <table className="w-full text-left text-sm">
        {head}
        {body(long ? s.rows.slice(0, PAPER_TOP) : s.rows)}
      </table>
      {long && (
        <details className="fold border-t border-line" open={mine >= PAPER_TOP}>
          <summary className="px-4 text-sm text-brand">Show all {s.rows.length} players</summary>
          <table className="w-full text-left text-sm">{body(s.rows.slice(PAPER_TOP))}</table>
        </details>
      )}
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="px-2 py-3">
      <dt className="text-[11px] font-semibold tracking-wide text-muted uppercase">{label}</dt>
      <dd className="mt-0.5 text-lg font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

function LinkRow({ href, icon, label, live }: { href: string; icon: IconName; label: string; live?: boolean }) {
  return (
    <Link href={href} className="row font-medium">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
        <Icon name={icon} className="size-5" />
      </span>
      {label}
      {live && (
        <span className="relative ml-1 flex size-2">
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-brand opacity-60" />
          <span className="relative inline-flex size-2 rounded-full bg-brand" />
        </span>
      )}
      <Icon name="chevron" className="chev size-4" />
    </Link>
  );
}
