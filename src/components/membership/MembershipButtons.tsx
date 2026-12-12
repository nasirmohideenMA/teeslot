"use client";

import { useActionState, useState, useTransition } from "react";
import { committeeDecision, saveMembershipSettings, sponsorDecision } from "@/lib/membership-actions";
import type { FormState } from "@/lib/actions";
import type { MembershipSettings } from "@/lib/membership";
import { Message } from "../Message";
import { useKeptForm } from "../useKeptForm";

export function SponsorButtons({ slug, appId }: { slug: string; appId: string }) {
  const [state, setState] = useState<FormState>();
  const [busy, start] = useTransition();
  if (state?.ok) return <Message state={state} />;
  const go = (approve: boolean) => {
    if (!approve && !confirm("Decline this application? It will not go ahead.")) return;
    start(async () => setState(await sponsorDecision(slug, appId, approve)));
  };
  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <button className="btn py-1.5 text-sm" disabled={busy} onClick={() => go(true)}>I support this application</button>
        <button className="btn-quiet" disabled={busy} onClick={() => go(false)}>Decline</button>
      </div>
      <Message state={state} />
    </div>
  );
}

export function CommitteeForm({ slug, appId, canApprove }: { slug: string; appId: string; canApprove: boolean }) {
  const [state, action, pending] = useActionState(committeeDecision.bind(null, slug, appId), undefined);
  const kept = useKeptForm(state, action);
  if (state?.ok) return <Message state={state} />;
  return (
    <form ref={kept.ref} onSubmit={kept.onSubmit} className="card space-y-3 p-4">
      <h2 className="font-semibold">Committee decision</h2>
      <div>
        <label className="label" htmlFor="note">Note to the applicant (optional)</label>
        <input id="note" name="note" className="input" />
      </div>
      <Message state={state} />
      <div className="flex gap-2">
        {canApprove && (
          <button className="btn" disabled={pending} name="decision" value="approve">Approve and make member</button>
        )}
        <button className="btn-quiet text-red-700" disabled={pending} name="decision" value="decline">Decline</button>
      </div>
      {!canApprove && <p className="text-xs text-neutral-500">Approval opens once both the proposer and the seconder have signed.</p>}
    </form>
  );
}

export function MembershipSettingsForm({ slug, s }: { slug: string; s: MembershipSettings }) {
  const [state, action, pending] = useActionState(saveMembershipSettings.bind(null, slug), undefined);
  const kept = useKeptForm(state, action);
  return (
    <form ref={kept.ref} onSubmit={kept.onSubmit} className="card space-y-3 p-4">
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="open" defaultChecked={s.open} className="size-5" /> Take applications on the apply page
      </label>
      <div>
        <label className="label" htmlFor="requiredDocs">Documents every applicant must upload (one per line)</label>
        <textarea id="requiredDocs" name="requiredDocs" rows={4} className="input" defaultValue={s.requiredDocs.join("\n")} />
      </div>
      <div>
        <label className="label" htmlFor="intro">Note at the top of the apply page (optional)</label>
        <textarea id="intro" name="intro" rows={2} className="input" defaultValue={s.intro} />
      </div>
      <Message state={state} />
      <button className="btn" disabled={pending}>{pending ? "Saving…" : "Save"}</button>
    </form>
  );
}
