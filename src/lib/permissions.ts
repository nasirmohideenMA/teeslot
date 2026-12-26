// Staff permissions, ticked per person by the secretary. Admins can do everything.

export const PERMISSIONS = {
  teesheet: "Tee sheet",
  billing: "Billing",
  tournaments: "Tournaments",
  academy: "Academy and coaching",
  charges: "Clubhouse charges",
  events: "Events and notices",
  reports: "Club summary, view only",
  scores: "Approve and correct scores",
} as const;

export type Permission = keyof typeof PERMISSIONS;

type Who = { role: "member" | "staff" | "admin"; permissions?: string[] | null };

export function can(m: Who | null | undefined, p: Permission): boolean {
  if (!m) return false;
  if (m.role === "admin") return true;
  if (m.role !== "staff") return false;
  const perms = m.permissions ?? [];
  return perms.length === 0 || perms.includes(p); // no ticks yet = every staff area
}

/**
 * The screen a person lands on after signing in (path after "/<club>", "" = Book), from what they may do.
 * Ordinary members book; the secretary manages; staff go to their main area.
 */
export function landingFor(m: Who, opts: { coach?: boolean } = {}): string {
  if (m.role === "member") return "";
  if (m.role === "admin") return "/manage";
  const perms = m.permissions ?? [];
  if (!perms.length) return "/staff"; // every area: the manager runs the day from the tee sheet
  if (perms.includes("billing")) return "/billing";
  if (perms.includes("reports")) return "/manage"; // club at a glance
  if (perms.includes("tournaments")) return "/competitions";
  if (perms.includes("charges")) return "/club/charges";
  if (perms.includes("academy")) return opts.coach ? "/club/coach" : "/club/coaches";
  if (perms.includes("teesheet")) return "/staff";
  return "/manage";
}

/** Short name of a landing screen, for the "Go to" card on the home page. */
export function landingLabel(path: string): string {
  return (
    {
      "/manage": "Club at a glance",
      "/staff": "Today's tee sheet",
      "/billing": "Billing",
      "/competitions": "Competitions",
      "/club/charges": "Clubhouse slips",
      "/club/coach": "My lessons",
      "/club/coaches": "Coaches and lessons",
    }[path] ?? "Manage"
  );
}

/**
 * Does this person see only Play? Guests from other clubs always do. Ordinary members do once the club has chosen
 * "Play only", unless the secretary has given them the whole app. The committee and staff (any staff or secretary
 * role) always see everything.
 */
export function playOnly(
  club: { play_only?: boolean | null },
  m: { role: string; play_guest?: boolean | null; full_app?: boolean | null } | null | undefined,
): boolean {
  if (!m) return false;
  if (m.play_guest) return true;
  return !!club.play_only && m.role === "member" && !m.full_app;
}

/** Plays at the club (and pays dues): ordinary members, and committee members who hold staff access. Not employees. */
export const isClubMember = (m: { role: string; category: string }) => m.role === "member" || m.category.toLowerCase() !== "staff";
