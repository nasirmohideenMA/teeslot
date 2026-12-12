"use client";

import { useActionState, useState } from "react";
import { submitApplication } from "@/lib/membership-actions";
import { Message } from "../Message";
import { useKeptForm } from "../useKeptForm";

export default function ApplyForm({ slug, categories, docs }: { slug: string; categories: string[]; docs: string[] }) {
  const [state, action, pending] = useActionState(submitApplication.bind(null, slug), undefined);
  const kept = useKeptForm(state, action);
  const [tooBig, setTooBig] = useState<string | null>(null);
  return (
    <form ref={kept.ref} onSubmit={kept.onSubmit} className="mt-4 space-y-5">
      <fieldset className="card grid grid-cols-2 gap-3 p-4">
        <legend className="px-1 text-sm font-semibold">About you</legend>
        <F label="Full name" name="name" wide autoComplete="name" />
        <F label="Mobile number" name="phone" type="tel" autoComplete="tel" />
        <F label="Email (optional)" name="email" type="email" autoComplete="email" />
        <F label="Date of birth" name="dob" type="date" />
        <F label="Occupation" name="occupation" />
        <div className="col-span-2">
          <label className="label" htmlFor="address">Address</label>
          <textarea id="address" name="address" rows={2} className="input" required autoComplete="street-address" />
        </div>
        <div className="col-span-2">
          <label className="label" htmlFor="category">Membership you are applying for</label>
          <select id="category" name="category" className="input" required defaultValue="">
            <option value="" disabled>Choose</option>
            {categories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </div>
        <input name="website" className="hidden" tabIndex={-1} autoComplete="off" aria-hidden />
      </fieldset>

      <fieldset className="card grid grid-cols-2 gap-3 p-4">
        <legend className="px-1 text-sm font-semibold">Proposer and seconder</legend>
        <p className="col-span-2 text-sm text-neutral-600">Two club members who support your application. They will get a WhatsApp asking them to sign it.</p>
        <F label="Proposer's name" name="proposerName" />
        <F label="Proposer's mobile" name="proposerPhone" type="tel" />
        <F label="Seconder's name" name="seconderName" />
        <F label="Seconder's mobile" name="seconderPhone" type="tel" />
      </fieldset>

      {docs.length > 0 && (
        <fieldset className="card space-y-3 p-4">
          <legend className="px-1 text-sm font-semibold">Documents</legend>
          <p className="text-sm text-neutral-600">PDF, JPG or PNG, up to 2 MB each. A clear phone photo is fine.</p>
          {docs.map((d, i) => (
            <div key={i}>
              <label className="label" htmlFor={`doc${i}`}>{d}</label>
              <input
                id={`doc${i}`}
                name={`doc${i}`}
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                required
                className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-neutral-100 file:px-3 file:py-2"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  setTooBig(f && f.size > 2 * 1024 * 1024 ? `${d} is too big. Each file can be up to 2 MB.` : null);
                }}
              />
            </div>
          ))}
        </fieldset>
      )}

      <Message state={tooBig ? { error: tooBig } : state} />
      <button className="btn w-full" disabled={pending || !!tooBig}>{pending ? "Sending…" : "Send application"}</button>
    </form>
  );
}

function F({ label, name, type = "text", wide, autoComplete }: { label: string; name: string; type?: string; wide?: boolean; autoComplete?: string }) {
  const optional = label.includes("optional");
  return (
    <div className={wide ? "col-span-2" : "col-span-2 sm:col-span-1"}>
      <label className="label" htmlFor={name}>{label}</label>
      <input id={name} name={name} type={type} className="input" required={!optional && type !== "date" && name !== "occupation"} autoComplete={autoComplete} />
    </div>
  );
}
