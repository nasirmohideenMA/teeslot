"use client";

import { useEffect, useState } from "react";

export type MemberChoice = { id: string; name: string; sub?: string };

/**
 * Pick one member by typing part of their name or mobile, instead of scrolling a list of hundreds.
 * Sends the chosen id as a hidden input called `name`.
 */
export default function MemberSearch({
  members,
  name = "memberId",
  id,
  label = "Member",
  required = true,
  resetKey,
}: {
  members: MemberChoice[];
  name?: string;
  id?: string;
  label?: string;
  required?: boolean;
  /** Change it to clear the choice, e.g. after the form was saved. */
  resetKey?: unknown;
}) {
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<MemberChoice | null>(null);
  useEffect(() => {
    setPicked(null);
    setQuery("");
  }, [resetKey]);

  const q = query.trim().toLowerCase();
  const digits = q.replace(/\D/g, "");
  const matches = q
    ? members
        .filter((m) => m.name.toLowerCase().includes(q) || (digits.length >= 3 && (m.sub ?? "").replace(/\D/g, "").includes(digits)))
        .slice(0, 6)
    : [];

  return (
    <div>
      <label className="label" htmlFor={id}>{label}</label>
      {picked ? (
        <div className="input flex items-center justify-between gap-2">
          <span className="truncate">
            {picked.name}
            {picked.sub && <span className="text-muted"> · {picked.sub}</span>}
          </span>
          <button type="button" className="shrink-0 text-sm text-brand underline" onClick={() => setPicked(null)}>
            Change
          </button>
        </div>
      ) : (
        <>
          <input
            id={id}
            className="input"
            placeholder="Type a name or mobile"
            autoComplete="off"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {matches.length > 0 && (
            <ul className="card mt-1 divide-y divide-line">
              {matches.map((m) => (
                <li key={m.id}>
                  <button
                    type="button"
                    className="flex min-h-11 w-full items-center justify-between gap-2 px-3 text-left text-sm"
                    onClick={() => {
                      setPicked(m);
                      setQuery("");
                    }}
                  >
                    <span className="truncate font-medium">{m.name}</span>
                    {m.sub && <span className="shrink-0 text-muted">{m.sub}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {q && !matches.length && <p className="mt-1 text-sm text-muted">No member matches.</p>}
        </>
      )}
      {/* A hidden "required" field cannot stop the form, so the server checks the choice too. */}
      <input type="hidden" name={name} value={picked?.id ?? ""} data-required={required || undefined} />
    </div>
  );
}
