import { test } from "node:test";
import assert from "node:assert/strict";
import { activeTab, shownCount } from "../src/lib/nav";

const tabs = [
  { href: "", match: ["", "/book", "/slot"] },
  { href: "/bookings", match: ["/bookings", "/scores", "/competitions"] },
  { href: "/club", match: ["/club", "/events"] },
  { href: "/manage", match: ["/manage", "/staff", "/club/charges", "/competitions/new"] },
];

test("Book tab only for the home page and booking pages", () => {
  assert.equal(activeTab(tabs, ""), "");
  assert.equal(activeTab(tabs, "/book"), "");
  assert.equal(activeTab(tabs, "/slot"), "");
  assert.equal(activeTab(tabs, "/bookingsx"), undefined);
});

test("detail pages belong to their section", () => {
  assert.equal(activeTab(tabs, "/bookings/abc"), "/bookings");
  assert.equal(activeTab(tabs, "/events/1/edit"), "/club");
});

test("the longest prefix wins: staff pages inside Club or My golf go to Manage", () => {
  assert.equal(activeTab(tabs, "/club/charges"), "/manage");
  assert.equal(activeTab(tabs, "/club/notices"), "/club");
  assert.equal(activeTab(tabs, "/competitions/new"), "/manage");
  assert.equal(activeTab(tabs, "/competitions/123"), "/bookings");
});

test("long lists show 20 rows unless more are asked for", () => {
  assert.equal(shownCount(undefined), 20);
  assert.equal(shownCount("40"), 40);
  assert.equal(shownCount("-3"), 20);
  assert.equal(shownCount("abc"), 20);
  assert.equal(shownCount("999999"), 2000);
});

test("daysBetween counts whole days", async () => {
  const { daysBetween } = await import("../src/lib/time");
  assert.equal(daysBetween("2026-12-11", "2026-12-14"), 3);
  assert.equal(daysBetween("2026-12-14", "2026-12-14"), 0);
  assert.equal(daysBetween("2026-02-27", "2026-03-01"), 2);
});
