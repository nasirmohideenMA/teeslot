"use client";

/** Send a browser error to the server log, once per message per page load. */
const sent = new Set<string>();
export function reportError(e: unknown) {
  try {
    const err = e instanceof Error ? e : new Error(String((e as { message?: string })?.message ?? e));
    const key = err.message;
    if (sent.has(key) || sent.size > 10) return;
    sent.add(key);
    const digest = (e as { digest?: string })?.digest;
    const body = JSON.stringify({
      path: location.pathname + location.search,
      message: err.message + (digest ? ` (digest ${digest})` : ""),
      stack: err.stack ?? "",
    });
    if (navigator.sendBeacon) navigator.sendBeacon("/api/client-error", new Blob([body], { type: "application/json" }));
    else fetch("/api/client-error", { method: "POST", body, keepalive: true, headers: { "content-type": "application/json" } }).catch(() => {});
  } catch {}
}

/** A new deploy can remove the scripts an open page still points at. Reload once to pick up the new version. */
export function isStaleBuild(e: unknown) {
  const m = String((e as { message?: string; name?: string })?.message ?? "") + String((e as { name?: string })?.name ?? "");
  return /ChunkLoadError|Loading chunk|Loading CSS chunk|Failed to fetch dynamically imported module|Importing a module script failed/i.test(m);
}
export function reloadOnce() {
  try {
    const k = "teeslot-reloaded";
    const last = Number(sessionStorage.getItem(k) || 0);
    if (Date.now() - last < 60_000) return false;
    sessionStorage.setItem(k, String(Date.now()));
    location.reload();
    return true;
  } catch {
    return false;
  }
}
