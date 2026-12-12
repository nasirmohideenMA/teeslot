import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { clubMembers, requirePermission } from "@/lib/data";
import { teeSets } from "@/lib/scores";
import { compBoard, compGroups, compPrizes, getCompetition, rupees, type Entry } from "@/lib/tournaments";
import {
  addLateEntry,
  addPrize,
  deleteCompetition,
  makeDraw,
  markPaid,
  moveEntry,
  publishDraw,
  publishResults,
  removePrize,
  setEntryHandicap,
  setGroupTime,
  setPrizeWinner,
  withdrawEntry,
} from "@/lib/tournament-actions";
import { awardPrizes, formatName, hcpText, indexOf, ordinal, prizeStandings, PRIZE_LABEL } from "@/lib/tournament";
import { formatIndex } from "@/lib/handicap";
import { formatDate, formatTime } from "@/lib/time";
import ActionButton from "@/components/competitions/ActionButton";
import ActionForm from "@/components/competitions/ActionForm";
import CompetitionForm from "@/components/competitions/CompetitionForm";

const TABS = [
  ["entries", "Entries"],
  ["draw", "Draw"],
  ["results", "Prizes and results"],
  ["settings", "Settings"],
] as const;

export default async function ManageCompetition({
  params,
  searchParams,
}: {
  params: Promise<{ club: string; id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const { club: slug, id } = await params;
  const tab = (await searchParams).tab ?? "entries";
  const { club } = await requirePermission(slug, "tournaments");
  const comp = await getCompetition(club.id, id);
  if (!comp) notFound();
  const base = `/${slug}/competitions/${comp.id}`;
  const [{ tee, field, entries }, groups, prizes, members, tees] = await Promise.all([
    compBoard(comp),
    compGroups(comp.id),
    compPrizes(comp.id),
    clubMembers(club.id),
    teeSets(club.id),
  ]);
  const entered = entries.filter((e) => e.status === "entered");
  const waitlist = entries.filter((e) => e.status === "waitlist");
  const hcpOf = new Map(field.flatMap((c) => c.entryIds.map((eid) => [eid, c.hcps[eid]] as const)));
  const divOf = new Map(field.map((c) => [c.id, c.division]));
  const team = comp.format === "fourball" || comp.format === "scramble";
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;

  return (
    <div className="space-y-5">
      <Link href={base} className="text-sm text-neutral-600">← {comp.name}</Link>
      <div>
        <h1 className="text-xl font-semibold">Manage: {comp.name}</h1>
        <p className="text-sm text-neutral-600">
          {formatDate(comp.play_date, "long")} · {formatName(comp.format, comp.scoring, comp.team_size)} · {comp.entered} entered
          {comp.waiting > 0 && `, ${comp.waiting} waiting`}
          {comp.results_published ? " · Results published" : comp.draw_published ? " · Draw published" : comp.entries_open ? " · Entries open" : " · Entries closed"}
        </p>
      </div>
      <nav className="flex gap-1 overflow-x-auto border-b border-neutral-200 text-sm">
        {TABS.filter(([k]) => !(k === "draw" && comp.format === "matchplay")).map(([k, label]) => (
          <Link key={k} href={`${base}/manage?tab=${k}`} className={`whitespace-nowrap border-b-2 px-3 py-2 ${tab === k ? "border-brand font-medium text-brand" : "border-transparent text-neutral-600"}`}>
            {label}
          </Link>
        ))}
        {comp.format === "matchplay" && (
          <Link href={`${base}/bracket`} className="whitespace-nowrap border-b-2 border-transparent px-3 py-2 text-neutral-600">Bracket</Link>
        )}
      </nav>

      {tab === "entries" && (
        <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
          <section className="space-y-3">
            {!tee && comp.format !== "matchplay" && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Choose the tees in Settings so handicaps can be worked out.</p>}
            <EntryTable slug={slug} entries={entered} hcpOf={hcpOf} divOf={divOf} fee={comp.visitor_fee} />
            {waitlist.length > 0 && (
              <>
                <h2 className="font-semibold">Waiting list</h2>
                <EntryTable slug={slug} entries={waitlist} hcpOf={hcpOf} divOf={divOf} fee={comp.visitor_fee} />
              </>
            )}
          </section>
          <aside className="space-y-4">
            <div className="card space-y-3 p-4">
              <h2 className="font-semibold">Add a late entry</h2>
              <ActionForm action={addLateEntry.bind(null, slug, comp.id)} submit="Add member" className="flex flex-wrap gap-2">
                <select name="member_id" className="input" aria-label="Member" required defaultValue="">
                  <option value="" disabled>Choose a member…</option>
                  {members
                    .filter((m) => !entries.some((e) => e.member_id === m.id))
                    .map((m) => (
                      <option key={m.id} value={m.id}>{m.name}</option>
                    ))}
                </select>
              </ActionForm>
              <p className="text-xs text-neutral-500">Late entries skip the field limit. The entry fee goes on the member&apos;s bill.</p>
              <h3 className="pt-2 text-sm font-semibold">Non-member</h3>
              <ActionForm action={addLateEntry.bind(null, slug, comp.id)} submit="Add non-member" quiet className="grid gap-2">
                <input name="name" className="input" placeholder="Name" aria-label="Name" required />
                <input name="phone" className="input" placeholder="Mobile number" aria-label="Mobile number" inputMode="tel" required />
                <input name="home_club" className="input" placeholder="Home club" aria-label="Home club" />
                <input name="index" className="input" placeholder="Handicap index, e.g. 14.2" aria-label="Handicap index" inputMode="decimal" />
              </ActionForm>
            </div>
            {comp.open && (
              <div className="card space-y-1 p-4 text-sm">
                <h2 className="font-semibold">Link for non-members</h2>
                <p className="text-neutral-600">Share this on WhatsApp. No sign-in needed.</p>
                <a href={`${base}/register`} className="break-all text-brand underline">{`${origin}${base}/register`}</a>
              </div>
            )}
          </aside>
        </div>
      )}

      {tab === "draw" && comp.format !== "matchplay" && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-start gap-3">
            <ActionButton
              action={makeDraw.bind(null, slug, comp.id)}
              label={groups.length ? "Redo the draw" : "Make the draw"}
              quiet={groups.length > 0}
              confirm={groups.length ? "Make a new draw? Moves you made will be lost." : undefined}
            />
            {groups.length > 0 && (
              <ActionButton
                action={publishDraw.bind(null, slug, comp.id)}
                label={comp.draw_published ? "Send the draw again" : "Publish the draw"}
                confirm={comp.draw_published ? "Send everyone their tee time again?" : "Publish and send every player their tee time on WhatsApp? Entries will close."}
              />
            )}
          </div>
          <p className="text-sm text-neutral-600">
            Players are grouped by handicap{team ? " into balanced teams" : ""}, {comp.group_size} to a group,{" "}
            {comp.shotgun ? `all starting at ${formatTime(comp.start_time)} on different holes` : `from ${formatTime(comp.start_time)} every ${comp.interval_min} minutes on hole ${comp.start_tee}`}
            . The tee sheet is blocked for those times. Move players before publishing.
          </p>
          {groups.length > 0 && (
            <ul className="grid gap-3 md:grid-cols-2">
              {groups.map((g) => {
                const players = entered.filter((e) => e.group_no === g.group_no);
                return (
                  <li key={g.id} className="card p-3">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="font-semibold">Group {g.group_no}</span>
                      <ActionForm action={setGroupTime.bind(null, slug, comp.id)} submit="Set" quiet className="flex items-center gap-1 text-sm">
                        <input type="hidden" name="group" value={g.id} />
                        <input type="time" name="time" defaultValue={g.tee_time} className="input max-w-28 py-1" aria-label={`Group ${g.group_no} time`} />
                        <span className="text-neutral-500">hole</span>
                        <input name="hole" defaultValue={g.start_hole} className="input max-w-14 py-1" aria-label={`Group ${g.group_no} hole`} inputMode="numeric" />
                      </ActionForm>
                    </div>
                    <ul className="space-y-1">
                      {players.map((e) => (
                        <MoveRow key={e.id} slug={slug} compId={comp.id} e={e} hcp={hcpOf.get(e.id)} team={team} groups={groups.map((x) => x.group_no)} teams={[...new Set(entered.map((x) => x.team_no).filter((t): t is number => t != null))].sort((a, b) => a - b)} />
                      ))}
                    </ul>
                  </li>
                );
              })}
            </ul>
          )}
          {groups.length > 0 && entered.some((e) => e.group_no == null) && (
            <div className="card p-3">
              <h2 className="mb-2 font-semibold">Not in a group yet</h2>
              <ul className="space-y-1">
                {entered
                  .filter((e) => e.group_no == null)
                  .map((e) => (
                    <MoveRow key={e.id} slug={slug} compId={comp.id} e={e} hcp={hcpOf.get(e.id)} team={team} groups={groups.map((x) => x.group_no)} teams={[...new Set(entered.map((x) => x.team_no).filter((t): t is number => t != null))].sort((a, b) => a - b)} />
                  ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {tab === "results" && (
        <ResultsTab slug={slug} comp={comp} prizes={prizes} field={field} entries={entered} />
      )}

      {tab === "settings" && (
        <div className="max-w-2xl space-y-6">
          <CompetitionForm slug={slug} id={comp.id} value={comp} tees={tees.map((t) => ({ id: t.id, name: t.name }))} startTees={club.rules.startTees} />
          <form action={deleteCompetition.bind(null, slug, comp.id)} className="card space-y-2 p-4">
            <h2 className="font-semibold">Cancel this competition</h2>
            <p className="text-sm text-neutral-600">Deletes it, credits members&apos; entry fees and frees the tee sheet.</p>
            <button className="btn-quiet text-red-700">Delete competition</button>
          </form>
        </div>
      )}
    </div>
  );
}

function EntryTable({
  slug,
  entries,
  hcpOf,
  divOf,
  fee,
}: {
  slug: string;
  entries: Entry[];
  hcpOf: Map<string, number>;
  divOf: Map<string, string | null>;
  fee: number;
}) {
  if (!entries.length) return <p className="text-sm text-neutral-500">No entries yet.</p>;
  return (
    <div className="card overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm">
        <thead>
          <tr className="text-left text-neutral-500">
            <th className="px-3 py-2 font-medium">Player</th>
            <th className="px-3 py-2 font-medium">Index for this event</th>
            <th className="px-3 py-2 text-right font-medium">Gets</th>
            <th className="px-3 py-2 font-medium">Fee</th>
            <th className="px-3 py-2" />
          </tr>
        </thead>
        <tbody>
          {entries.map((e) => {
            const idx = indexOf(e);
            return (
              <tr key={e.id} className="border-t border-neutral-100 align-top">
                <td className="px-3 py-2">
                  <div className="font-medium">{e.name}</div>
                  {e.visitor && (
                    <div className="text-xs text-neutral-500">
                      Non-member{e.home_club ? `, ${e.home_club}` : ""} · {e.phone}
                    </div>
                  )}
                </td>
                <td className="px-3 py-2">
                  <ActionForm action={setEntryHandicap.bind(null, slug, e.id)} submit={e.hcp_confirmed ? "Save" : "Confirm"} quiet className="flex flex-wrap items-center gap-1">
                    <input
                      name="index"
                      defaultValue={e.index_override != null ? formatIndex(e.index_override) : ""}
                      placeholder={e.declared_index != null ? formatIndex(e.declared_index) : "none"}
                      className="input max-w-20 py-1"
                      aria-label={`Index for ${e.name}`}
                      inputMode="decimal"
                    />
                  </ActionForm>
                  <div className="mt-1 text-xs text-neutral-500">
                    {e.visitor ? "Their index" : "Club index"}: {formatIndex(e.declared_index)}
                    {e.index_override != null && " · changed for this event"}
                    {idx == null && <span className="text-amber-700"> · no handicap: plays off 0 until you set one</span>}
                    {e.visitor && !e.hcp_confirmed && <span className="text-amber-700"> · check and confirm</span>}
                  </div>
                </td>
                <td className="px-3 py-2 text-right">
                  {hcpOf.has(e.id) ? hcpText(hcpOf.get(e.id)!) : "–"}
                  {divOf.get(e.id) && <div className="text-xs text-neutral-500">Div {divOf.get(e.id)}</div>}
                </td>
                <td className="px-3 py-2">
                  {e.visitor ? (
                    e.paid ? (
                      <form action={markPaid.bind(null, slug, e.id, false)}>
                        <span className="text-green-700">Paid{e.paid_method === "online" ? " online" : ""}</span>{" "}
                        <button className="text-xs text-neutral-500 underline">undo</button>
                      </form>
                    ) : fee > 0 ? (
                      <form action={markPaid.bind(null, slug, e.id, true)}>
                        <button className="btn-quiet py-1">Mark {rupees(fee)} paid</button>
                      </form>
                    ) : (
                      <span className="text-neutral-500">Free</span>
                    )
                  ) : e.charge_id ? (
                    <span className="text-neutral-600">On bill</span>
                  ) : (
                    <span className="text-neutral-500">–</span>
                  )}
                </td>
                <td className="px-3 py-2 text-right">
                  <ActionButton quiet action={withdrawEntry.bind(null, slug, e.id)} label="Withdraw" confirm={`Withdraw ${e.name}? A member's entry fee is credited back.`} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function MoveRow({
  slug,
  compId,
  e,
  hcp,
  team,
  groups,
  teams,
}: {
  slug: string;
  compId: string;
  e: Entry;
  hcp?: number;
  team: boolean;
  groups: number[];
  teams: number[];
}) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 text-sm">
      <span>
        {team && e.team_no != null && <span className="mr-1 rounded bg-neutral-100 px-1.5 text-xs">Team {e.team_no}</span>}
        {e.name} <span className="text-neutral-500">({hcp == null ? "–" : hcpText(hcp)})</span>
      </span>
      <ActionForm action={moveEntry.bind(null, slug, compId)} submit="Move" quiet className="flex items-center gap-1">
        <input type="hidden" name="entry" value={e.id} />
        <select name="to" className="input max-w-32 py-1 text-sm" aria-label={`Move ${e.name}`} defaultValue={team ? String(e.team_no ?? "") : String(e.group_no ?? "")}>
          {team
            ? teams.map((t) => (
                <option key={t} value={t}>Team {t}</option>
              ))
            : groups.map((g) => (
                <option key={g} value={g}>Group {g}</option>
              ))}
          <option value="new">{team ? "New team" : "New group"}</option>
        </select>
      </ActionForm>
    </li>
  );
}

async function ResultsTab({
  slug,
  comp,
  prizes,
  field,
  entries,
}: {
  slug: string;
  comp: NonNullable<Awaited<ReturnType<typeof getCompetition>>>;
  prizes: Awaited<ReturnType<typeof compPrizes>>;
  field: Awaited<ReturnType<typeof compBoard>>["field"];
  entries: Entry[];
}) {
  const base = `/${slug}/competitions/${comp.id}`;
  const auto = prizes.filter((p) => p.kind === "gross" || p.kind === "net");
  const preview = awardPrizes(
    auto.map((p) => ({ id: p.id, kind: p.kind as "gross" | "net", division: p.division, place: p.place })),
    (kind, division) => prizeStandings(field, comp, kind, division),
    comp.main_prize_first,
  );
  const name = new Map(field.map((c) => [c.id, c.name]));
  const finished = field.filter((c) => c.result.thru === 18).length;
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
      <section className="space-y-3">
        {comp.format !== "matchplay" && (
          <>
            <h2 className="font-semibold">Prizes</h2>
            <ul className="card divide-y divide-neutral-100">
              {prizes.length === 0 && <li className="p-3 text-sm text-neutral-500">No prizes yet.</li>}
              {prizes.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                  <span className="font-medium">
                    {PRIZE_LABEL[p.kind]}
                    {p.division && ` · Division ${p.division}`}
                    {(p.kind === "gross" || p.kind === "net") && ` · ${ordinal(p.place)}`}
                    {p.hole && ` · hole ${p.hole}`}
                  </span>
                  <span className="flex flex-wrap items-center gap-2">
                    {p.kind === "gross" || p.kind === "net" ? (
                      <span className="text-neutral-600">
                        {comp.results_published ? "Won by " : "Now: "}
                        <strong>{name.get((comp.results_published ? p.winner_entry_id : preview.get(p.id)) ?? "") ?? "–"}</strong>
                      </span>
                    ) : (
                      <form action={setPrizeWinner.bind(null, slug, comp.id, p.id)} className="flex items-center gap-1">
                        <select name="winner" defaultValue={p.winner_entry_id ?? ""} className="input max-w-44 py-1" aria-label={`Winner of ${PRIZE_LABEL[p.kind]}`}>
                          <option value="">Choose the winner…</option>
                          {entries.map((e) => (
                            <option key={e.id} value={e.id}>{e.name}</option>
                          ))}
                        </select>
                        <button className="btn-quiet py-1">Save</button>
                      </form>
                    )}
                    <form action={removePrize.bind(null, slug, comp.id, p.id)}>
                      <button className="text-xs text-neutral-500 underline">remove</button>
                    </form>
                  </span>
                </li>
              ))}
            </ul>
            <p className="text-xs text-neutral-500">
              Gross and net winners are picked from the leaderboard (ties split by countback). A player wins only one of them: the {comp.main_prize_first} prize comes first.
            </p>
          </>
        )}
        <div className="card space-y-2 p-4">
          <h2 className="font-semibold">{comp.results_published ? "Results are published" : "Publish results"}</h2>
          {comp.format !== "matchplay" && (
            <p className="text-sm text-neutral-600">
              {finished} of {field.length} {field[0]?.entryIds.length > 1 ? "teams" : "players"} have a full card.{" "}
              {comp.format === "individual" && comp.scoring === "stroke" && "Members' cards are added to their handicap records, marked by their group's scorer."}
            </p>
          )}
          <ActionButton
            action={publishResults.bind(null, slug, comp.id)}
            label={comp.results_published ? "Update results" : "Publish results"}
            confirm={comp.results_published ? undefined : "Publish the results and send every member a WhatsApp summary?"}
          />
          <div className="flex gap-3 text-sm">
            {comp.format === "matchplay" ? (
              <Link href={`${base}/bracket`} className="text-brand underline">Bracket</Link>
            ) : (
              <>
                <Link href={`${base}/leaderboard`} className="text-brand underline">Leaderboard</Link>
                <Link href={`${base}/score`} className="text-brand underline">Enter scores</Link>
              </>
            )}
          </div>
        </div>
      </section>
      {comp.format !== "matchplay" && (
        <aside>
          <ActionForm action={addPrize.bind(null, slug, comp.id)} submit="Add prize" className="card grid gap-2 p-4">
            <h2 className="font-semibold">Add a prize</h2>
            <select name="kind" className="input" aria-label="Prize">
              {Object.entries(PRIZE_LABEL).map(([k, l]) => (
                <option key={k} value={k}>{l}</option>
              ))}
            </select>
            {comp.divisions.length > 0 && (
              <select name="division" className="input" aria-label="Division">
                <option value="">Whole field</option>
                {comp.divisions.map((d) => (
                  <option key={d.name} value={d.name}>Division {d.name}</option>
                ))}
              </select>
            )}
            <div className="grid grid-cols-2 gap-2">
              <input name="place" className="input" placeholder="Place (1, 2…)" aria-label="Place" inputMode="numeric" />
              <input name="hole" className="input" placeholder="Hole (LD/NTP)" aria-label="Hole" inputMode="numeric" />
            </div>
          </ActionForm>
        </aside>
      )}
    </div>
  );
}
