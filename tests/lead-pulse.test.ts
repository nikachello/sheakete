import assert from "node:assert/strict";
import { test } from "node:test";
import { confirmationRate, dailyAverage, hoursSince, isQuiet } from "../src/lib/lead-pulse";
import { countReasons, NO_REASON, OTHER_REASON, reasonBucket } from "../src/lib/orders/cancel-reasons";

const H = 3_600_000;

test("confirmation rate counts only decided leads", () => {
  assert.equal(confirmationRate(18, 16)?.toFixed(1), "52.9");
  assert.equal(confirmationRate(0, 0), null);
  assert.equal(confirmationRate(3, 0), 100);
});

test("a stopped business is flagged after the quiet period", () => {
  const now = new Date("2026-12-19T18:00:00Z");
  const lastLead = new Date(now.getTime() - 10 * 24 * H);
  assert.equal(isQuiet(lastLead, now, 24), true);
  assert.equal(isQuiet(new Date(now.getTime() - 5 * H), now, 24), false);
  assert.equal(isQuiet(null, now, 24), true);
  assert.equal(hoursSince(null, now), Infinity);
});

test("daily average over a week", () => {
  assert.equal(dailyAverage(10, 7), 1.4);
  assert.equal(dailyAverage(0, 7), 0);
});

test("cancel reasons are bucketed and counted", () => {
  assert.equal(reasonBucket("ძვირია"), "ძვირია");
  assert.equal(reasonBucket("სამსახურშია"), OTHER_REASON);
  assert.equal(reasonBucket(null), NO_REASON);
  assert.deepEqual(countReasons(["ძვირია", null, "ძვირია", "რაღაც"]), [
    { reason: "ძვირია", count: 2 },
    { reason: NO_REASON, count: 1 },
    { reason: OTHER_REASON, count: 1 },
  ]);
});
