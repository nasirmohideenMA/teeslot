"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { previewGhinList, saveGhinList, type GhinPreview } from "@/lib/score-actions";
import { formatIndex } from "@/lib/handicap";

/** Secretary: paste or upload the GHIN list, check the matches, then save. */
export default function GhinImport({ slug }: { slug: string }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [rows, setRows] = useState<GhinPreview | null>(null);
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const good = rows?.filter((r) => r.memberId && !r.problem) ?? [];
  const bad = rows?.filter((r) => !r.memberId || r.problem) ?? [];

  async function check(t: string) {
    setBusy(true);
    setMsg(null);
    const r = await previewGhinList(slug, t).catch(() => ({ error: "No signal. Try again." }) as { rows?: GhinPreview; error?: string });
    setBusy(false);
    if (r.error) return setMsg({ error: r.error });
    setRows(r.rows ?? []);
  }

  async function save() {
    setBusy(true);
    const r = await saveGhinList(slug, good.map((x) => ({ memberId: x.memberId!, ghin: x.ghin, index: x.index }))).catch(
      () => ({ error: "No signal. Try again." }) as { saved?: number; error?: string },
    );
    setBusy(false);
    if (r.error) return setMsg({ error: r.error });
    setMsg({ ok: `Saved for ${r.saved} ${r.saved === 1 ? "member" : "members"}.` });
    setRows(null);
    setText("");
    router.refresh();
  }

  if (rows)
    return (
      <div className="space-y-3" data-testid="ghin-preview">
        <p className="text-sm">
          <strong>{good.length}</strong> ready to save{bad.length ? <>, <strong className="text-amber-700">{bad.length}</strong> need a look</> : null}.
        </p>
        {bad.length > 0 && (
          <ul className="card divide-y divide-line text-sm" data-testid="ghin-problems">
            {bad.map((r) => (
              <li key={r.line} className="p-3">
                <span className="font-medium">{r.name || r.memberNo || r.ghin}</span>
                <span className="block text-xs text-amber-700">Line {r.line}: {r.problem}</span>
              </li>
            ))}
          </ul>
        )}
        {good.length > 0 && (
          <div className="card overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted">
                <tr>
                  <th className="p-2">Member</th>
                  <th className="p-2 text-right">Now</th>
                  <th className="p-2 text-right">New</th>
                </tr>
              </thead>
              <tbody>
                {good.map((r) => (
                  <tr key={r.line} className="border-t border-line">
                    <td className="p-2">
                      {r.memberName}
                      <span className="block text-xs text-muted">GHIN {r.ghin || "–"} · by {r.how}</span>
                    </td>
                    <td className="p-2 text-right text-muted">
                      {r.oldIndex != null ? formatIndex(r.oldIndex) : "–"}
                      {r.oldOn && <span className="block text-xs">{r.oldOn}</span>}
                    </td>
                    <td className="p-2 text-right font-semibold">{r.index != null ? formatIndex(r.index) : "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="flex gap-2">
          <button type="button" className="btn flex-1" disabled={busy || !good.length} onClick={save} data-testid="ghin-save">
            {busy ? "Saving…" : `Save ${good.length}`}
          </button>
          <button type="button" className="btn-quiet" onClick={() => setRows(null)}>Back</button>
        </div>
      </div>
    );

  return (
    <div className="space-y-3">
      <textarea
        className="input min-h-40 font-mono text-xs"
        placeholder={"GHIN Number,Golfer Name,Handicap Index\n1234567,\"Shetty, Ravi\",14.2"}
        value={text}
        onChange={(e) => setText(e.target.value)}
        aria-label="GHIN list"
      />
      <label className="btn-quiet w-full cursor-pointer">
        Or choose a CSV file
        <input
          type="file"
          accept=".csv,.txt,text/csv,text/plain"
          className="sr-only"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            const t = await f.text();
            setText(t);
            check(t);
          }}
        />
      </label>
      {msg?.error && <p className="text-sm text-red-700">{msg.error}</p>}
      {msg?.ok && <p className="text-sm text-green-700">{msg.ok}</p>}
      <button type="button" className="btn w-full" disabled={busy || !text.trim()} onClick={() => check(text)} data-testid="ghin-check">
        {busy ? "Checking…" : "Check the list"}
      </button>
    </div>
  );
}
