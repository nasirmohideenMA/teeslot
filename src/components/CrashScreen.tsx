"use client";

import { useEffect } from "react";
import { isStaleBuild, reloadOnce, reportError } from "@/lib/report-error";

/** Shown instead of a blank error page: reports the problem and offers a way back. */
export default function CrashScreen({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    reportError(error);
    if (isStaleBuild(error)) reloadOnce();
  }, [error]);
  const home = typeof location !== "undefined" ? "/" + (location.pathname.split("/")[1] ?? "") : "/";
  return (
    <div style={{ minHeight: "60vh", display: "grid", placeItems: "center", padding: 24, fontFamily: "system-ui, sans-serif", textAlign: "center" }}>
      <div>
        <h1 style={{ fontSize: 20, fontWeight: 600 }}>Something went wrong</h1>
        <p style={{ color: "#666", marginTop: 8 }}>Please try again. We have been told about it.</p>
        <div style={{ marginTop: 20, display: "flex", gap: 12, justifyContent: "center" }}>
          <button onClick={() => (isStaleBuild(error) ? location.reload() : reset())} style={{ minHeight: 44, padding: "0 20px", borderRadius: 12, border: 0, background: "#1f6f43", color: "#fff", fontSize: 16 }}>
            Try again
          </button>
          <a href={home} style={{ minHeight: 44, padding: "0 20px", borderRadius: 12, border: "1px solid #ccc", display: "inline-flex", alignItems: "center", color: "#222", textDecoration: "none" }}>
            Home
          </a>
        </div>
      </div>
    </div>
  );
}
