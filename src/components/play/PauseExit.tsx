"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { leaveGroup } from "@/lib/play-actions";
import { pauseRound, resumeRound } from "@/lib/pause";

/** Exit: I leave, the group plays on, my holes stay on the card. */
export function useExit(slug: string, groupId: string) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const exit = async () => {
    if (!confirm("Exit this round? Your holes stay on the card and the group plays on.")) return;
    setBusy(true);
    await leaveGroup(slug, groupId).catch(() => null);
    resumeRound(groupId);
    router.push(`/${slug}/play`);
    router.refresh();
  };
  return { exit, busy };
}

/** Pause round and Exit round, side by side (Play page and the hole screen's More). */
export default function PauseExit({ slug, groupId, onPause }: { slug: string; groupId: string; onPause?: () => void }) {
  const { exit, busy } = useExit(slug, groupId);
  return (
    <div className="grid grid-cols-2 gap-2" data-testid="pause-exit">
      <button
        type="button"
        className="btn-quiet min-h-14 text-base"
        onClick={() => {
          pauseRound(groupId);
          onPause?.();
        }}
        data-testid="pause-round"
      >
        Pause round
      </button>
      <button type="button" className="btn-quiet min-h-14 text-base text-red-700" onClick={exit} disabled={busy} data-testid="exit-round">
        {busy ? "Leaving…" : "Exit round"}
      </button>
    </div>
  );
}

/** The whole screen while a round is paused on this phone: GPS and the clock are stopped until Resume. */
export function PausedScreen({ slug, groupId, hole }: { slug: string; groupId: string; hole?: number }) {
  const { exit, busy } = useExit(slug, groupId);
  return (
    <div className="fixed inset-0 z-[70] flex flex-col items-center justify-center gap-6 bg-white px-6 text-center" data-testid="paused">
      <div>
        <p className="text-4xl font-bold tracking-tight">Round paused</p>
        <p className="mt-3 text-lg text-muted">GPS and the round clock are off on this phone.{hole ? ` You were on hole ${hole}.` : ""}</p>
      </div>
      <button type="button" className="btn min-h-16 w-full max-w-sm text-xl" onClick={() => resumeRound(groupId)} data-testid="resume-round">
        Resume
      </button>
      <button type="button" className="min-h-12 text-base font-medium text-red-700" onClick={exit} disabled={busy}>
        {busy ? "Leaving…" : "Exit round"}
      </button>
    </div>
  );
}
