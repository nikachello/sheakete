import assert from "node:assert/strict";
import { test } from "node:test";
import { buildCallQueue, fillScript, type QueueLead } from "../src/lib/call-queue";

const now = new Date("2026-12-19T12:00:00Z");
const ago = (min: number) => new Date(now.getTime() - min * 60_000);
const lead = (id: string, status: string, o: Partial<QueueLead> = {}): QueueLead => ({
  id, status, createdAt: ago(60), updatedAt: ago(60), followUpAt: null, ...o,
});

test("due call-backs first, then new leads oldest first, then retries", () => {
  const q = buildCallQueue([
    lead("retry", "NO_ANSWER", { updatedAt: ago(180) }),
    lead("new-late", "PENDING", { createdAt: ago(10) }),
    lead("new-early", "PENDING", { createdAt: ago(90) }),
    lead("cb", "CALLBACK", { followUpAt: ago(5) }),
  ], now, 120);
  assert.deepEqual(q.due.map((d) => d.lead.id), ["cb", "new-early", "new-late", "retry"]);
  assert.equal(q.later.length, 0);
});

test("unanswered and future call-backs wait until their time", () => {
  const q = buildCallQueue([
    lead("retry-soon", "NO_ANSWER", { updatedAt: ago(30) }),
    lead("cb-tomorrow", "CALLBACK", { followUpAt: new Date(now.getTime() + 24 * 3_600_000) }),
    lead("done", "CANCELLED"),
  ], now, 120);
  assert.equal(q.due.length, 0);
  assert.deepEqual(q.later.map((d) => d.lead.id), ["retry-soon", "cb-tomorrow"]);
  assert.equal(q.later[0].since.getTime(), ago(30).getTime() + 120 * 60_000);
});

test("the script is filled with the lead's details", () => {
  assert.equal(
    fillScript("გამარჯობა, {name}! {product}, {price}. {city}", { name: "ნინო", product: "ნათურა", price: "54.00 ₾", city: null }),
    "გამარჯობა, ნინო! ნათურა, 54.00 ₾. ",
  );
});
