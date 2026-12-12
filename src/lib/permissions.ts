// Staff permissions, ticked per person by the secretary. Admins can do everything.

export const PERMISSIONS = {
  teesheet: "Tee sheet",
  billing: "Billing",
  tournaments: "Tournaments",
  academy: "Academy and coaching",
  charges: "Clubhouse charges",
  events: "Events and notices",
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
