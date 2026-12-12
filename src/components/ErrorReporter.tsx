"use client";

import { useEffect } from "react";
import { isStaleBuild, reloadOnce, reportError } from "@/lib/report-error";

/** Catches errors outside React (scripts, promises) and reports them. A stale build reloads once. */
export default function ErrorReporter() {
  useEffect(() => {
    const onError = (ev: ErrorEvent) => {
      const e = ev.error ?? new Error(ev.message);
      reportError(e);
      if (isStaleBuild(e)) reloadOnce();
    };
    const onRejection = (ev: PromiseRejectionEvent) => {
      reportError(ev.reason);
      if (isStaleBuild(ev.reason)) reloadOnce();
    };
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);
  return null;
}
