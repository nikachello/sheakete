import { test } from "node:test";
import assert from "node:assert/strict";
import { daysIn, presetDays, rangeWindow, resolvePeriod } from "../src/lib/periods";
import { MIN_FORECAST_DAYS, distinctDays } from "../src/lib/months";
import { proratedAmount } from "../src/lib/expense-proration";

const TZ = "Asia/Tbilisi"; // UTC+4: a day starts at 20:00 UTC the day before
const now = new Date("2026-12-19T10:00:00Z");
const iso = (d: Date) => d.toISOString();

test("no parameters means the month view", () => {
  assert.deepEqual(resolvePeriod({}, now, TZ), { kind: "month", month: null });
  assert.deepEqual(resolvePeriod({ month: "2026-11" }, now, TZ), { kind: "month", month: { year: 2026, month: 11 } });
});

test("last 7 days is today and the six days before it", () => {
  const p = resolvePeriod({ range: "7d" }, now, TZ);
  assert.equal(p.kind, "range");
  if (p.kind !== "range") return;
  assert.equal(iso(p.start), "2026-12-12T20:00:00.000Z"); // 13 Dec 00:00 Tbilisi
  assert.equal(iso(p.end), "2026-12-19T20:00:00.000Z"); // end of 19 Dec
  assert.equal(daysIn(p), 7);
});

test("yesterday is one whole day", () => {
  const p = resolvePeriod({ range: "yesterday" }, now, TZ);
  if (p.kind !== "range") return assert.fail();
  assert.equal(iso(p.start), "2026-12-17T20:00:00.000Z");
  assert.equal(iso(p.end), "2026-12-18T20:00:00.000Z");
});

test("two dates are inclusive, in either order", () => {
  for (const q of [{ from: "2026-12-01", to: "2026-12-10" }, { from: "2026-12-10", to: "2026-12-01" }]) {
    const p = resolvePeriod(q, now, TZ);
    if (p.kind !== "range") return assert.fail();
    assert.equal(iso(p.start), "2026-11-30T20:00:00.000Z");
    assert.equal(iso(p.end), "2026-12-10T20:00:00.000Z");
    assert.equal(daysIn(p), 10);
    assert.equal(p.preset, null);
  }
});

test("a range never reaches past today; bad or future dates fall back to the month", () => {
  const p = resolvePeriod({ from: "2026-12-15", to: "2027-01-31" }, now, TZ);
  if (p.kind !== "range") return assert.fail();
  assert.equal(iso(p.end), "2026-12-19T20:00:00.000Z");
  assert.equal(resolvePeriod({ from: "2027-01-01", to: "2027-01-31" }, now, TZ).kind, "month");
  assert.equal(resolvePeriod({ from: "2026-02-31", to: "2026-03-05" }, now, TZ).kind, "month");
  assert.equal(resolvePeriod({ from: "2026-12-01" }, now, TZ).kind, "month");
});

test("a finished range is compared with the same number of days before it", () => {
  const p = resolvePeriod({ from: "2026-12-01", to: "2026-12-10" }, now, TZ);
  if (p.kind !== "range") return assert.fail();
  const w = rangeWindow(p, now);
  assert.equal(w.partial, false);
  assert.equal(iso(w.compareStart), "2026-11-20T20:00:00.000Z"); // 21 Nov
  assert.equal(iso(w.compareEnd), iso(p.start)); // up to 30 Nov
});

test("a range that includes today is compared with the same elapsed part", () => {
  const p = resolvePeriod({ range: "7d" }, now, TZ);
  if (p.kind !== "range") return assert.fail();
  const w = rangeWindow(p, now);
  assert.equal(w.partial, true);
  assert.equal(iso(w.end), iso(now));
  assert.equal(iso(w.compareStart), "2026-12-05T20:00:00.000Z");
  assert.equal(iso(w.compareEnd), "2026-12-12T10:00:00.000Z"); // same hour a week earlier
});

test("a monthly expense is shared by days", () => {
  const rent = { amount: 300, monthStart: new Date("2026-11-30T20:00:00Z"), monthEnd: new Date("2026-12-31T20:00:00Z") };
  const d = (s: string) => new Date(s);
  // 10 of December's 31 days
  assert.ok(Math.abs(proratedAmount(rent, d("2026-11-30T20:00:00Z"), d("2026-12-10T20:00:00Z")) - 300 * 10 / 31) < 1e-9);
  // the whole month and more: never above the amount
  assert.equal(proratedAmount(rent, d("2026-11-01T00:00:00Z"), d("2027-01-15T00:00:00Z")), 300);
  // no overlap
  assert.equal(proratedAmount(rent, d("2026-10-01T00:00:00Z"), d("2026-11-01T00:00:00Z")), 0);
});

test("presetDays: first and last day of a preset, both included", () => {
  assert.deepEqual(presetDays("today", "2026-12-19"), { from: "2026-12-19", to: "2026-12-19" });
  assert.deepEqual(presetDays("yesterday", "2026-12-01"), { from: "2026-11-30", to: "2026-11-30" });
  assert.deepEqual(presetDays("7d", "2026-12-19"), { from: "2026-12-13", to: "2026-12-19" });
  assert.deepEqual(presetDays("30d", "2026-01-05"), { from: "2025-12-07", to: "2026-01-05" });
});

test("distinctDays counts calendar days in the shop's zone", () => {
  const d = (s: string) => new Date(s);
  // 19:30 and 20:30 UTC are two different days in Tbilisi (UTC+4).
  assert.equal(distinctDays([d("2026-12-01T19:30:00Z"), d("2026-12-01T20:30:00Z"), d("2026-12-01T21:00:00Z")], TZ), 2);
  assert.equal(distinctDays([], TZ), 0);
  assert.equal(MIN_FORECAST_DAYS, 14);
});
