"use client";

import { useActionState, useState } from "react";
import { enterResults, saveMatch, saveSeason } from "@/lib/league-actions";
import { Message } from "../Message";
import { useKeptForm } from "../useKeptForm";

type Opt = { id: string; name: string };

export function SeasonForm({ slug, defaults }: { slug: string; defaults: { name: string; from: string; to: string; points: string } }) {
  const [state, action, pending] = useActionState(saveSeason.bind(null, slug), undefined);
  const kept = useKeptForm(state, action);
  return (
    <form ref={kept.ref} onSubmit={kept.onSubmit} className="card grid grid-cols-2 gap-3 p-4">
      <div className="col-span-2">
        <label className="label" htmlFor="s-name">Season name</label>
        <input id="s-name" name="name" className="input" defaultValue={defaults.name} />
      </div>
      <div>
        <label className="label" htmlFor="s-from">First day</label>
        <input id="s-from" name="from" type="date" className="input" defaultValue={defaults.from} />
      </div>
      <div>
        <label className="label" htmlFor="s-to">Last day</label>
        <input id="s-to" name="to" type="date" className="input" defaultValue={defaults.to} />
      </div>
      <div className="col-span-2">
        <label className="label" htmlFor="s-points">Points for 1st, 2nd, 3rd…</label>
        <input id="s-points" name="points" className="input" defaultValue={defaults.points} />
        <p className="mt-1 text-xs text-neutral-500">Places after the end of the list get no points. Saving a season with the same name updates it.</p>
      </div>
      <div className="col-span-2 space-y-2">
        <Message state={state} />
        <button className="btn" disabled={pending}>{pending ? "Saving…" : "Save season"}</button>
      </div>
    </form>
  );
}

export function ResultsForm({ slug, members, today }: { slug: string; members: Opt[]; today: string }) {
  const [state, action, pending] = useActionState(enterResults.bind(null, slug), undefined);
  const kept = useKeptForm(state, action);
  const [rows, setRows] = useState(8);
  return (
    <form ref={kept.ref} onSubmit={kept.onSubmit} className="card space-y-3 p-4">
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label" htmlFor="r-event">Event</label>
          <input id="r-event" name="event" className="input" placeholder="December Monthly Medal" />
        </div>
        <div>
          <label className="label" htmlFor="r-date">Played on</label>
          <input id="r-date" name="date" type="date" className="input" defaultValue={today} />
        </div>
      </div>
      <div className="grid grid-cols-[1fr_4.5rem_4.5rem] gap-2 text-sm font-medium text-neutral-700">
        <span>Player</span>
        <span>Place</span>
        <span>Points</span>
      </div>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="grid grid-cols-[1fr_4.5rem_4.5rem] gap-2">
          <select name="memberId" className="input" aria-label={`Player ${i + 1}`} defaultValue="">
            <option value="">–</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>{m.name}</option>
            ))}
          </select>
          <input name="position" className="input" inputMode="numeric" defaultValue={i + 1} aria-label={`Place ${i + 1}`} />
          <input name="points" className="input" inputMode="numeric" placeholder="auto" aria-label={`Points ${i + 1}`} />
        </div>
      ))}
      <button type="button" className="btn-quiet" onClick={() => setRows(rows + 4)}>More rows</button>
      <p className="text-xs text-neutral-500">Leave points as &quot;auto&quot; to use the season&apos;s points table. Entering the same event and date again replaces those players&apos; results.</p>
      <Message state={state} />
      <button className="btn" disabled={pending}>{pending ? "Saving…" : "Save results"}</button>
    </form>
  );
}

export function MatchForm({ slug, members, today }: { slug: string; members: Opt[]; today: string }) {
  const [state, action, pending] = useActionState(saveMatch.bind(null, slug), undefined);
  const kept = useKeptForm(state, action);
  const [games, setGames] = useState(4);
  const select = (name: string, label: string) => (
    <select name={name} className="input" aria-label={label} defaultValue="">
      <option value="">–</option>
      {members.map((m) => (
        <option key={m.id} value={m.id}>{m.name}</option>
      ))}
    </select>
  );
  return (
    <form ref={kept.ref} onSubmit={kept.onSubmit} className="card space-y-3 p-4">
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label" htmlFor="m-opp">Against</label>
          <input id="m-opp" name="opponent" className="input" placeholder="Bangalore Golf Club" />
        </div>
        <div>
          <label className="label" htmlFor="m-date">Date</label>
          <input id="m-date" name="date" type="date" className="input" defaultValue={today} />
        </div>
        <div>
          <label className="label" htmlFor="m-venue">Venue</label>
          <input id="m-venue" name="venue" className="input" />
        </div>
        <div>
          <label className="label" htmlFor="m-ha">Home or away</label>
          <select id="m-ha" name="homeAway" className="input">
            <option value="home">Home</option>
            <option value="away">Away</option>
          </select>
        </div>
      </div>
      <h3 className="font-medium">Games</h3>
      {Array.from({ length: games }, (_, i) => (
        <fieldset key={i} className="grid grid-cols-2 gap-2 rounded-lg border border-neutral-200 p-2 sm:grid-cols-5">
          <legend className="px-1 text-xs text-neutral-500">Game {i + 1}</legend>
          {select("p1", `Game ${i + 1} our player`)}
          {select("p2", `Game ${i + 1} partner`)}
          <input name="opp" className="input" placeholder="Their players" aria-label={`Game ${i + 1} opponents`} />
          <select name="result" className="input" aria-label={`Game ${i + 1} result`} defaultValue="won">
            <option value="won">We won</option>
            <option value="lost">We lost</option>
            <option value="halved">Halved</option>
          </select>
          <input name="score" className="input" placeholder="e.g. 3&2" aria-label={`Game ${i + 1} score`} />
        </fieldset>
      ))}
      <button type="button" className="btn-quiet" onClick={() => setGames(games + 2)}>More games</button>
      <div>
        <label className="label" htmlFor="m-notes">Notes (optional)</label>
        <input id="m-notes" name="notes" className="input" />
      </div>
      <p className="text-xs text-neutral-500">Leave a game&apos;s players empty to skip it. The overall result is worked out from the games: a win is 1 point, a halved game half a point each.</p>
      <Message state={state} />
      <button className="btn" disabled={pending}>{pending ? "Saving…" : "Save match"}</button>
    </form>
  );
}
