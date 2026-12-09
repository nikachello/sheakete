import assert from "node:assert/strict";
import { test } from "node:test";
import { monthRangeInZone, monthsBetweenInZone, yearMonthInZone } from "../src/lib/time";
import { comparisonWindow, parseYearMonth } from "../src/lib/months";

const TZ = "Asia/Tbilisi"; // UTC+4, no DST

test("a moment just after midnight on the 1st belongs to the new month in Tbilisi", () => {
  // 2026-12-31 21:00 UTC = 2027-01-01 01:00 in Tbilisi.
  const at = new Date("2026-12-31T21:00:00Z");
  assert.deepEqual(yearMonthInZone(at, TZ), { year: 2027, month: 1 });
  const r = monthRangeInZone(at, TZ);
  assert.equal(r.start.toISOString(), "2026-12-31T20:00:00.000Z");
  assert.equal(r.end.toISOString(), "2027-01-31T20:00:00.000Z");
});

test("previous month crosses the year boundary", () => {
  const r = monthRangeInZone(new Date("2027-01-10T12:00:00Z"), TZ, -1);
  assert.deepEqual({ year: r.year, month: r.month }, { year: 2026, month: 12 });
  assert.equal(r.start.toISOString(), "2026-11-30T20:00:00.000Z");
});

test("expense months for a period are counted in local months", () => {
  const { start, end } = monthRangeInZone(new Date("2026-12-15T12:00:00Z"), TZ);
  // start is 30 Nov 20:00 UTC, but in Tbilisi it is already December.
  assert.deepEqual(monthsBetweenInZone(start, new Date(end.getTime() - 1), TZ), [{ year: 2026, month: 12 }]);
});


test("a running month is compared with the same days of the previous one", () => {
  const sel = monthRangeInZone(new Date("2026-12-09T08:00:00Z"), TZ);
  const prev = monthRangeInZone(new Date("2026-12-09T08:00:00Z"), TZ, -1);
  const w = comparisonWindow(sel, prev, new Date("2026-12-09T08:00:00Z"));
  assert.equal(w.partial, true);
  // Dec 1 00:00 → Dec 9 12:00 local is 8.5 days; same span from Nov 1.
  assert.equal(w.compareEnd.getTime() - w.compareStart.getTime(), w.end.getTime() - w.start.getTime());

  const done = comparisonWindow(prev, monthRangeInZone(new Date("2026-12-09T08:00:00Z"), TZ, -2), new Date("2026-12-09T08:00:00Z"));
  assert.equal(done.partial, false);
  assert.equal(done.end.getTime(), prev.end.getTime());
});

test("month query values are validated", () => {
  assert.deepEqual(parseYearMonth("2026-11"), { year: 2026, month: 11 });
  assert.equal(parseYearMonth("2026-13"), null);
  assert.equal(parseYearMonth(undefined), null);
});
