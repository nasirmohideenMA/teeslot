"use client";

import { useActionState, useState, useTransition } from "react";
import { requestChange, requestDeletion, saveProfile } from "@/lib/booking-actions";
import type { FormState } from "@/lib/actions";
import { Message } from "../Message";
import Avatar from "./Avatar";

/** Shrink a photo in the browser to a small JPEG (max 256 px), so it can be kept in the database. */
async function shrink(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, fail) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = fail;
      i.src = url;
    });
    const scale = Math.min(1, 256 / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    for (const q of [0.85, 0.7, 0.5]) {
      const out = canvas.toDataURL("image/jpeg", q);
      if (out.length < 130_000) return out;
    }
    return canvas.toDataURL("image/jpeg", 0.3);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function ProfileForm({
  slug,
  name,
  photo,
  email,
  showPhone,
}: {
  slug: string;
  name: string;
  photo: string | null;
  email: string;
  showPhone: boolean;
}) {
  const [state, action, pending] = useActionState(saveProfile.bind(null, slug), undefined);
  const [newPhoto, setNewPhoto] = useState<string>("");
  const [error, setError] = useState("");
  const shown = newPhoto === "remove" ? null : newPhoto || photo;
  return (
    <form action={action} className="card mt-4 space-y-4 p-4">
      <input type="hidden" name="photo" value={newPhoto} />
      <div className="flex items-center gap-4">
        <Avatar name={name} photo={shown} size={72} />
        <div className="space-y-1">
          <label className="btn-quiet cursor-pointer">
            {shown ? "Change photo" : "Add a photo"}
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                setError("");
                try {
                  setNewPhoto(await shrink(f));
                } catch {
                  setError("That photo could not be read. Try a JPEG or PNG.");
                }
              }}
            />
          </label>
          {shown && (
            <button type="button" className="block text-sm text-red-600" onClick={() => setNewPhoto("remove")}>
              Remove photo
            </button>
          )}
        </div>
      </div>
      {error && <p className="text-sm text-red-700">{error}</p>}
      <div>
        <label className="label" htmlFor="email">Email (for club bills)</label>
        <input id="email" name="email" type="email" className="input" defaultValue={email} placeholder="you@example.com" />
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="showPhone" defaultChecked={showPhone} className="mt-1" />
        <span>Show my mobile number to other members in the directory</span>
      </label>
      <Message state={state} />
      <button className="btn w-full" disabled={pending}>{pending ? "Saving…" : "Save profile"}</button>
    </form>
  );
}

export function ChangeRequestForm({ slug }: { slug: string }) {
  const [state, action, pending] = useActionState(requestChange.bind(null, slug), undefined);
  return (
    <form action={action} className="mt-2 space-y-2" key={state?.ok}>
      <textarea name="details" rows={2} className="input" placeholder="e.g. My new mobile number is 98450 12345" aria-label="What to change" />
      <Message state={state} />
      <button className="btn-quiet" disabled={pending}>Send to the club</button>
    </form>
  );
}

export function DeleteRequest({ slug, pending: already }: { slug: string; pending: boolean }) {
  const [state, setState] = useState<FormState>();
  const [busy, start] = useTransition();
  if (already && !state) return <p className="text-sm text-neutral-600">Your deletion request is with the club secretary.</p>;
  return (
    <div className="space-y-2">
      {!state?.ok && (
        <button
          className="rounded-lg border border-red-200 bg-white px-4 py-2 text-sm font-medium text-red-700"
          disabled={busy}
          onClick={() => {
            if (confirm("Ask the club to delete your personal data? Your login will be closed once it is done."))
              start(async () => setState(await requestDeletion(slug)));
          }}
        >
          Request deletion of my data
        </button>
      )}
      <Message state={state} />
    </div>
  );
}
