"use client";

import { useState, useTransition } from "react";
import { confirmCompCard } from "@/lib/tournament-actions";

/** Marker's one tap: confirm another player's finished competition card. */
export default function ConfirmCard({ slug, compId, entryId }: { slug: string; compId: string; entryId: string }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <span className="flex items-center gap-2">
      {msg && <span className="text-xs text-red-700">{msg}</span>}
      <button
        type="button"
        className="btn py-1.5 text-sm"
        disabled={pending}
        data-testid="confirm-card"
        onClick={() =>
          start(async () => {
            const r = await confirmCompCard(slug, compId, entryId);
            setMsg(r?.error ?? null);
          })
        }
      >
        {pending ? "…" : "Confirm"}
      </button>
    </span>
  );
}
