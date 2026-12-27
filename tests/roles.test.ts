import { test } from "node:test";
import assert from "node:assert/strict";
import { can, landingFor, playOnly } from "../src/lib/permissions";
import { isClock, isDay } from "../src/lib/time";

const staff = (permissions: string[]) => ({ role: "staff" as const, permissions });

test("each club role lands on its own screen", () => {
  assert.equal(landingFor({ role: "member" }), "");
  assert.equal(landingFor({ role: "admin" }), "/manage"); // secretary
  assert.equal(landingFor(staff([])), "/staff"); // manager: every area
  assert.equal(landingFor(staff(["teesheet", "tournaments", "events", "reports"])), "/manage"); // captain
  assert.equal(landingFor(staff(["billing", "reports"])), "/billing"); // treasurer
  assert.equal(landingFor(staff(["reports"])), "/manage"); // committee member
  assert.equal(landingFor(staff(["tournaments"])), "/competitions");
  assert.equal(landingFor(staff(["charges"])), "/club/charges"); // F&B
  assert.equal(landingFor(staff(["academy"]), { coach: true }), "/club/coach");
  assert.equal(landingFor(staff(["academy"])), "/club/coaches");
  assert.equal(landingFor(staff(["teesheet"])), "/staff");
});

test("view-only committee members can change nothing", () => {
  const c = staff(["reports"]);
  assert.equal(can(c, "reports"), true);
  for (const p of ["teesheet", "billing", "tournaments", "academy", "charges", "events"] as const) assert.equal(can(c, p), false);
  assert.equal(can({ role: "member" }, "reports"), false);
  assert.equal(can({ role: "admin" }, "reports"), true);
});

test("dates and times in links are checked before use", () => {
  assert.equal(isDay("2026-12-12"), true);
  assert.equal(isDay("2026-02-30"), false);
  assert.equal(isDay(""), false);
  assert.equal(isDay("2026-12-1"), false);
  assert.equal(isClock("06:30"), true);
  assert.equal(isClock("24:00"), false);
  assert.equal(isClock("6:30"), false);
});

test("each club installs as its own full-screen app", async () => {
  const { appName, clubManifest } = await import("../src/lib/app-icons");
  assert.equal(appName("Pilikula Golf Club"), "Pilikula");
  assert.equal(appName("Bangalore Golf & Country Club"), "Bangalore");
  assert.equal(appName("Golf Club"), "Golf Club");
  const m = clubManifest({ slug: "pilikula", name: "Pilikula Golf Club", brand_color: "#1f6f43", logo: "/clubs/pilikula" });
  assert.equal(m.start_url, "/pilikula");
  assert.ok(m.start_url.startsWith(m.scope));
  assert.equal(m.display, "standalone");
  assert.ok(m.icons.some((i) => i.purpose === "maskable" && i.src === "/clubs/pilikula/maskable-512.png"));
  const plain = clubManifest({ slug: "x", name: "X Club", brand_color: "#000000", logo: null });
  assert.ok(plain.icons.every((i) => i.src.startsWith("/icon-")));
});

test("committee members still play and pay; employees do not", async () => {
  const { isClubMember } = await import("../src/lib/permissions");
  assert.equal(isClubMember({ role: "member", category: "PM" }), true);
  assert.equal(isClubMember({ role: "staff", category: "PM" }), true); // captain with staff access
  assert.equal(isClubMember({ role: "staff", category: "Staff" }), false); // manager, coach
  assert.equal(isClubMember({ role: "admin", category: "Staff" }), false);
});

test("a Play-only club: members see only Play, the committee and staff see everything", () => {
  const on = { play_only: true };
  const off = { play_only: false };
  const m = (role: string, o: { full_app?: boolean; play_guest?: boolean } = {}) => ({ role, ...o });
  assert.equal(playOnly(on, m("member")), true);
  assert.equal(playOnly(on, m("member", { full_app: true })), false, "the secretary ticked 'Sees the whole app'");
  for (const role of ["staff", "admin"]) assert.equal(playOnly(on, m(role)), false, role);
  // Switch off: every member has the whole app, as before.
  assert.equal(playOnly(off, m("member")), false);
  assert.equal(playOnly({}, m("member")), false);
  // A visiting guest is Play only whatever the club chose, and no tick changes that.
  assert.equal(playOnly(off, m("member", { play_guest: true })), true);
  assert.equal(playOnly(on, m("member", { play_guest: true, full_app: true })), true);
  assert.equal(playOnly(on, null), false);
});
