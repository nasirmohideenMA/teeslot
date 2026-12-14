import Link from "next/link";
import Icon from "@/components/ui/Icon";
import { notFound } from "next/navigation";
import { requireMember } from "@/lib/data";
import { can } from "@/lib/permissions";
import { teeMap } from "@/lib/scores";
import { courseHandicap } from "@/lib/handicap";
import { compEntries, compMatches, getCompetition } from "@/lib/tournaments";
import { clearMatch, makeBracket, recordMatch } from "@/lib/tournament-actions";
import { indexOf, MATCH_RESULTS, matchStrokes, roundName } from "@/lib/tournament";
import ActionButton from "@/components/competitions/ActionButton";
import ActionForm from "@/components/competitions/ActionForm";

export default async function BracketPage({ params }: { params: Promise<{ club: string; id: string }> }) {
  const { club: slug, id } = await params;
  const { club, member } = await requireMember(slug);
  const comp = await getCompetition(club.id, id);
  if (!comp || comp.format !== "matchplay") notFound();
  const staff = can(member, "tournaments");
  const [matches, entries, tees] = await Promise.all([compMatches(comp.id), compEntries(comp.id, true), teeMap(club.id)]);
  const tee = comp.tee_set_id ? tees.get(comp.tee_set_id) : undefined;
  const byId = new Map(entries.map((e) => [e.id, e]));
  const ch = (eid: string) => {
    const i = indexOf(byId.get(eid)!);
    return i == null ? 0 : tee ? courseHandicap(i, tee) : Math.round(i);
  };
  const rounds = Math.max(0, ...matches.map((m) => m.round));
  const base = `/${slug}/competitions/${comp.id}`;
  const canRedo = !matches.some((m) => m.winner && m.result !== "Bye");
  const final = matches.find((m) => m.round === rounds);

  return (
    <div className="space-y-4">
      <Link href={base} className="inline-flex min-h-11 items-center text-sm text-muted">← {comp.name}</Link>
      <div>
        <p className="text-xs font-semibold tracking-wide text-muted uppercase">Bracket</p>
        <h1>{comp.name}</h1>
      </div>
      {final?.winner && (
        <div className="flex items-center gap-3 rounded-[var(--radius-card)] bg-brand p-4 text-white shadow-lg shadow-brand/15">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-white/15">
            <Icon name="trophy" className="size-6 text-amber-300" />
          </span>
          <div>
            <div className="text-xs font-semibold tracking-wide text-white/75 uppercase">Champion</div>
            <div className="text-lg font-semibold">
              {byId.get(final.winner)?.name} <span className="font-normal text-white/75">({final.result})</span>
            </div>
          </div>
        </div>
      )}
      {staff && canRedo && (
        <ActionButton
          action={makeBracket.bind(null, slug, comp.id)}
          label={matches.length ? "Redo the bracket" : "Make the bracket"}
          quiet={matches.length > 0}
          confirm={matches.length ? "Make a new bracket from the current entries?" : "Close entries and make the bracket?"}
        />
      )}
      {!matches.length ? (
        <p className="card p-5 text-center text-sm text-muted">The bracket is made once entries close ({comp.entered} entered so far). {comp.seeding === "random" ? "Random draw." : "Seeded by handicap."}</p>
      ) : (
        <div className="-mx-4 flex gap-4 overflow-x-auto px-4 pb-2">
          {Array.from({ length: rounds }, (_, r) => r + 1).map((r) => (
            <section key={r} className="w-60 shrink-0 space-y-3">
              <h2 className="px-1 text-xs font-semibold tracking-wide text-muted uppercase">{roundName(r, rounds)}</h2>
              {matches
                .filter((m) => m.round === r)
                .map((m) => {
                  const s = m.a && m.b ? matchStrokes(ch(m.a), ch(m.b), comp.allowance) : null;
                  const side = (eid: string | null, strokes?: number) => (
                    <div className={`flex min-h-11 items-center justify-between gap-2 px-3 py-2 text-sm ${m.winner && m.winner === eid ? "font-semibold text-brand" : m.winner ? "text-neutral-400" : "font-medium"}`}>
                      <span className="truncate">{eid ? byId.get(eid)?.name : r === 1 ? "Bye" : "–"}</span>
                      {strokes ? <span className="shrink-0 rounded-full bg-canvas px-2 py-0.5 text-[11px] font-medium text-muted">gets {strokes}</span> : null}
                    </div>
                  );
                  return (
                    <div key={m.id} className="card divide-y divide-line overflow-hidden">
                      {side(m.a, s?.a)}
                      {side(m.b, s?.b)}
                      {m.winner && m.result !== "Bye" && <div className="bg-canvas px-3 py-1.5 text-xs font-medium text-muted">Won {m.result}</div>}
                      {staff && m.a && m.b && (
                        <div className="space-y-2 p-2">
                          {!m.winner ? (
                            <ActionForm action={recordMatch.bind(null, slug, comp.id)} submit="Save result" quiet className="grid gap-1">
                              <input type="hidden" name="round" value={m.round} />
                              <input type="hidden" name="slot" value={m.slot} />
                              <select name="winner" className="input py-1 text-sm" aria-label="Winner" defaultValue="" required>
                                <option value="" disabled>Winner…</option>
                                <option value={m.a}>{byId.get(m.a)?.name}</option>
                                <option value={m.b}>{byId.get(m.b)?.name}</option>
                              </select>
                              <select name="result" className="input py-1 text-sm" aria-label="Result" defaultValue="" required>
                                <option value="" disabled>Result…</option>
                                {MATCH_RESULTS.map((x) => (
                                  <option key={x} value={x}>{x}</option>
                                ))}
                              </select>
                            </ActionForm>
                          ) : (
                            <ActionButton quiet action={clearMatch.bind(null, slug, comp.id, m.round, m.slot)} label="Clear result" confirm="Clear this result?" />
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
            </section>
          ))}
        </div>
      )}
      <p className="px-1 text-xs text-muted">
        Strokes: the lower handicap plays off 0 and the other player gets {comp.allowance}% of the difference in course handicaps.
      </p>
    </div>
  );
}
