import { test } from "node:test";
import assert from "node:assert/strict";
import { areaOf, indiaDay } from "../src/lib/usage-track";
import { ago, formatBytes } from "../src/lib/usage";

test("each page is counted under the part of the app it belongs to", () => {
  assert.equal(areaOf("/pilikula"), "home");
  assert.equal(areaOf("/pilikula/tee-times"), "booking");
  assert.equal(areaOf("/pilikula/play/hole/3"), "play");
  assert.equal(areaOf("/api/play/position"), "play");
  assert.equal(areaOf("/pilikula/competitions/abc/leaderboard"), "competitions");
  assert.equal(areaOf("/pilikula/billing"), "bill");
  assert.equal(areaOf("/pilikula/club/notices"), "club");
  assert.equal(areaOf("/pilikula/me"), "me");
  assert.equal(areaOf("/pilikula/admin/members"), "manage");
  assert.equal(areaOf("/pilikula/staff"), "desk");
  assert.equal(areaOf("/pilikula/usage"), "other");
  // not counted: files, background checks, timers, sign-in pages
  for (const p of ["/_next/static/x.js", "/pilikula/manifest.webmanifest", "/icon.svg", "/api/version", "/api/cron", "/pilikula/login", "/"])
    assert.equal(areaOf(p), null, p);
});

test("days are India days and figures read simply", () => {
  assert.equal(indiaDay(Date.parse("2026-12-16T18:29:00Z")), "2026-12-16");
  assert.equal(indiaDay(Date.parse("2026-12-16T18:31:00Z")), "2026-12-17");
  assert.equal(formatBytes(500 * 1024), "500 KB");
  assert.equal(formatBytes(4.2 * 1024 * 1024), "4.2 MB");
  assert.equal(formatBytes(42 * 1024 * 1024), "42 MB");
  const now = new Date("2026-12-16T10:00:00Z");
  assert.equal(ago(new Date("2026-12-16T09:59:30Z"), now), "Just now");
  assert.equal(ago(new Date("2026-12-16T09:48:00Z"), now), "12 min ago");
  assert.equal(ago(new Date("2026-12-15T09:00:00Z"), now), "Yesterday");
});
