"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

const BUILD = process.env.BUILD_ID ?? "";
const EVERY = 5 * 60 * 1000;
let last = 0;

/**
 * An installed app can stay open on a phone for days, still showing the screens it first loaded. When it comes
 * back to the front (or on a page change, at most every 5 minutes) it asks which build is live and reloads once
 * if it is newer. Never mid-round on Play or the hole map, where a reload would interrupt the player.
 */
export default function UpdateCheck() {
  const path = usePathname() ?? "";
  const busy = /\/(play|course)(\/|$)/.test(path);

  useEffect(() => {
    if (!BUILD || BUILD === "dev" || busy) return;
    const check = async () => {
      if (document.visibilityState !== "visible" || Date.now() - last < EVERY) return;
      last = Date.now();
      try {
        const r = await fetch("/api/version", { cache: "no-store" });
        const { build } = (await r.json()) as { build?: string };
        // Once per new build, so a mismatch that a reload cannot fix never loops.
        if (build && build !== BUILD && sessionStorage.getItem("teeslot-reloaded-for") !== build) {
          sessionStorage.setItem("teeslot-reloaded-for", build);
          window.location.reload();
        }
      } catch {
        // offline or the server is mid-deploy: try again next time
      }
    };
    check();
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    return () => {
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
    };
  }, [busy, path]);

  return null;
}
