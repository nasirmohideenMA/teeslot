"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

const KEY = "teeslot-install-dismissed";
const QUIET_DAYS = 30;

/**
 * Registers the service worker and offers to put the app on the home screen, so it opens full screen.
 * Android/Chrome: an "Install" button. iPhone Safari: how to add it. Never when already installed, never on TV pages.
 */
export default function InstallPrompt({ name, raised }: { name: string; raised: boolean }) {
  const path = usePathname() ?? "";
  const [mode, setMode] = useState<"android" | "ios" | null>(null);
  const [event, setEvent] = useState<InstallEvent | null>(null);
  // Not on the TV, and not while playing, where it would cover the score bar.
  const tv = /\/(tv|play|course)(\/|$)/.test(path);

  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    const dismissed = Number(localStorage.getItem(KEY) || 0);
    if (standalone || Date.now() - dismissed < QUIET_DAYS * 864e5) return;
    const onPrompt = (e: Event) => {
      e.preventDefault(); // show our own small bar instead of Chrome's
      setEvent(e as InstallEvent);
      setMode("android");
    };
    const onInstalled = () => setMode(null);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    const ua = navigator.userAgent;
    const iphone = /iPhone|iPad|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1);
    const safari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
    if (iphone && safari) setMode("ios");
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (!mode || tv) return null;
  const dismiss = () => {
    localStorage.setItem(KEY, String(Date.now()));
    setMode(null);
  };
  const install = async () => {
    if (!event) return;
    await event.prompt();
    await event.userChoice.catch(() => null);
    setEvent(null);
    dismiss();
  };

  return (
    <>
    {/* room at the end of the page, so the bar never hides the last row */}
    <div aria-hidden className="h-20 md:hidden" />
    <div
      role="dialog"
      aria-label="Install the app"
      className={`fixed inset-x-3 z-50 mx-auto flex max-w-md items-center gap-3 rounded-2xl bg-neutral-900 p-3 text-sm text-white shadow-lg print:hidden ${
        raised ? "bottom-[calc(var(--nav-h)+env(safe-area-inset-bottom)+0.75rem)] md:bottom-4" : "bottom-[calc(env(safe-area-inset-bottom)+0.75rem)]"
      }`}
    >
      <span className="min-w-0 flex-1">
        {mode === "android" ? (
          <>Put {name} on your home screen. It opens like an app.</>
        ) : (
          <>
            Add {name} to your home screen: tap <b>Share</b>{" "}
            <svg aria-hidden viewBox="0 0 24 24" className="inline size-4 align-[-2px]" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M12 3v12M8 7l4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
            </svg>
            , then <b>Add to Home Screen</b>.
          </>
        )}
      </span>
      {mode === "android" && (
        <button onClick={install} className="min-h-11 shrink-0 rounded-xl bg-white px-3 font-semibold text-neutral-900">
          Install
        </button>
      )}
      <button onClick={dismiss} aria-label="Not now" className="flex min-h-11 min-w-11 shrink-0 items-center justify-center text-white/70">
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M6 6l12 12M18 6 6 18" />
        </svg>
      </button>
    </div>
    </>
  );
}
