import Link from "next/link";
import { notFound } from "next/navigation";
import { requireMember } from "@/lib/data";
import { can } from "@/lib/permissions";
import { compBoard, compGroups, compPrizes, getCompetition, rupees } from "@/lib/tournaments";
import { enterCompetition, withdrawEntry } from "@/lib/tournament-actions";
import { formatName, ordinal, PRIZE_LABEL, viewsFor, VIEW_LABEL } from "@/lib/tournament";
import { formatDate, formatTime } from "@/lib/time";
import ActionButton from "@/components/competitions/ActionButton";
import Leaderboard, { scoreText } from "@/components/competitions/Leaderboard";
import Sponsor from "@/components/competitions/Sponsor";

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

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <Link href={`/${slug}/competitions`} className="text-sm text-neutral-600">← Competitions</Link>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">{comp.name}</h1>
          <p className="text-sm text-neutral-600">
            {formatDate(comp.play_date, "long")} · {formatName(comp.format, comp.scoring, comp.team_size)}
            {tee && ` · ${tee.name} tees`}
          </p>
        </div>
        {staff && <Link href={`${base}/manage`} className="btn-quiet shrink-0">Manage</Link>}
      </div>

      {(comp.sponsor_name || comp.has_logo) && <Sponsor base={base} name={comp.sponsor_name} logo={comp.has_logo} />}

      <div className="card space-y-1 p-4 text-sm">
        <p>
          {comp.shotgun ? `Shotgun start at ${formatTime(comp.start_time)}` : `First tee ${formatTime(comp.start_time)}`}
          {comp.format !== "matchplay" && ` · Handicap allowance ${comp.format === "scramble" ? comp.team_allowances.join("/") + "%" : comp.allowance + "%"}`}
        </p>
        <p>
          Entry {comp.entry_fee > 0 ? `${rupees(comp.entry_fee)} (goes on your bill)` : "free"}
          {comp.max_field && comp.entered < comp.max_field ? ` · ${comp.entered} of ${comp.max_field} places taken` : comp.max_field ? ` · Full (${comp.entered} entered)` : ` · ${comp.entered} entered`}
          {comp.waiting > 0 && ` · ${comp.waiting} waiting`}
        </p>
        {comp.divisions.length > 0 && <p>Divisions: {comp.divisions.map((d) => `${d.name} (${d.min}-${d.max})`).join(", ")}</p>}
        {comp.notes && <p className="whitespace-pre-line text-neutral-600">{comp.notes}</p>}
      </div>

      {/* Entering */}
      {!comp.results_published && (
        <div className="card p-4">
          {mine ? (
            <div className="space-y-2">
              <p className="font-medium text-green-800">
                {mine.status === "waitlist"
                  ? `You're on the waiting list (number ${waitlist.findIndex((e) => e.id === mine.id) + 1}). We'll message you if a place opens.`
                  : `You're entered.${mine.charge_id && comp.entry_fee > 0 ? ` The entry fee of ${rupees(comp.entry_fee)} is on your bill.` : ""}`}
              </p>
              {myGroup && comp.draw_published && (
                <p className="text-lg">
                  {comp.shotgun ? "Shotgun start" : "Tee time"} <strong>{formatTime(myGroup.tee_time)}</strong>, hole {myGroup.start_hole}
                  <span className="block text-sm text-neutral-600">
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
            <p className="text-sm text-neutral-600">Entries are closed.</p>
          )}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {comp.format === "matchplay" ? (
          <Link href={`${base}/bracket`} className="btn-quiet">See the bracket</Link>
        ) : (
          (started || comp.results_published) && <Link href={`${base}/leaderboard`} className="btn-quiet">{comp.results_published ? "Full results" : "Live leaderboard"}</Link>
        )}
        {staff && scoring && <Link href={`${base}/score`} className="btn-quiet">Enter scores for any group</Link>}
      </div>

      {/* Results */}
      {comp.results_published && comp.format !== "matchplay" && (
        <section className="space-y-3">
          <h2 className="font-semibold">Prize winners</h2>
          <ul className="card divide-y divide-neutral-100">
            {prizes.map((p) => {
              const w = p.winner_entry_id ? byId.get(p.winner_entry_id) : undefined;
              const c = p.winner_entry_id ? fieldById.get(p.winner_entry_id) : undefined;
              return (
                <li key={p.id} className="flex items-center justify-between gap-2 p-3 text-sm">
                  <span>
                    {PRIZE_LABEL[p.kind]}
                    {p.division && ` · Division ${p.division}`}
                    {(p.kind === "gross" || p.kind === "net") && p.place > 1 && ` · ${ordinal(p.place)}`}
                    {p.hole && ` · hole ${p.hole}`}
                  </span>
                  <span className="font-medium">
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
              <h3 className="border-b border-neutral-100 px-3 py-2 text-sm font-semibold">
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
          <h2 className="font-semibold">Draw</h2>
          <ul className="card mt-2 divide-y divide-neutral-100">
            {groups.map((g) => (
              <li key={g.id} className={`p-3 text-sm ${g.group_no === mine?.group_no ? "bg-green-50" : ""}`}>
                <span className="font-medium">{formatTime(g.tee_time)}</span>
                <span className="text-neutral-500"> · hole {g.start_hole} · </span>
                {entered.filter((e) => e.group_no === g.group_no).map((e) => e.name).join(", ")}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Field */}
      {!comp.draw_published && entered.length > 0 && (
        <section>
          <h2 className="font-semibold">Entered ({entered.length})</h2>
          <p className="mt-1 text-sm text-neutral-600">{entered.map((e) => e.name).join(", ")}</p>
        </section>
      )}
    </div>
  );
}
