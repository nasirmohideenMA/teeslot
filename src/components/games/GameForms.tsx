"use client";

import { useActionState, useState, useTransition } from "react";
import { joinGame, leaveGame, postGame } from "@/lib/games-actions";
import type { FormState } from "@/lib/actions";
import { Message } from "../Message";
import { useKeptForm } from "../useKeptForm";

export function PostGameForm({ slug, today }: { slug: string; today: string }) {
  const [state, action, pending] = useActionState(postGame.bind(null, slug), undefined);
  const kept = useKeptForm(state, action);
  return (
    <form ref={kept.ref} onSubmit={kept.onSubmit} className="card grid grid-cols-2 gap-3 p-4">
      <h2 className="col-span-2 font-semibold">I&apos;m looking for a game</h2>
      <div className="col-span-2">
        <label className="label" htmlFor="g-date">Day</label>
        <input id="g-date" name="date" type="date" min={today} defaultValue={today} className="input" required />
      </div>
      <div>
        <label className="label" htmlFor="g-from">From</label>
        <input id="g-from" name="from" type="time" defaultValue="06:00" className="input" required />
      </div>
      <div>
        <label className="label" htmlFor="g-to">Until</label>
        <input id="g-to" name="to" type="time" defaultValue="08:00" className="input" required />
      </div>
      <div className="col-span-2 flex gap-4">
        <label className="flex items-center gap-2"><input type="radio" name="holes" value="18" defaultChecked className="size-5" /> 18 holes</label>
        <label className="flex items-center gap-2"><input type="radio" name="holes" value="9" className="size-5" /> 9 holes</label>
      </div>
      <div className="col-span-2">
        <label className="label" htmlFor="g-note">Note (optional)</label>
        <input id="g-note" name="note" className="input" maxLength={200} placeholder="e.g. Friendly fourball, any level" />
      </div>
      <div className="col-span-2 space-y-2">
        <Message state={state} />
        <button className="btn w-full" disabled={pending}>{pending ? "Posting…" : "Post"}</button>
      </div>
    </form>
  );
}

export function GameButton({ slug, postId, kind }: { slug: string; postId: string; kind: "join" | "leave" | "close" }) {
  const [state, setState] = useState<FormState>();
  const [busy, start] = useTransition();
  const run = () => {
    if (kind === "close" && !confirm("Call off this game? The others will get a WhatsApp.")) return;
    start(async () => setState(await (kind === "join" ? joinGame : leaveGame)(slug, postId)));
  };
  return (
    <div className="space-y-1">
      <button className={kind === "join" ? "btn py-1.5 text-sm" : "btn-quiet"} disabled={busy} onClick={run}>
        {busy ? "…" : kind === "join" ? "Join" : kind === "leave" ? "Leave" : "Call off"}
      </button>
      {state?.error && <Message state={state} />}
    </div>
  );
}
