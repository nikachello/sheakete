import { test } from "node:test";
import assert from "node:assert/strict";
import { leadsStatsToCards } from "../src/utils/leads/mapper";

const outcomes = { days: 30, rate: 55.6, confirmed: 10, cancelled: 8 };

test("'to call' counts every lead the first tab lists, not only untouched ones", () => {
  // The live case: one lead waiting on a call-back used to show "active leads 0".
  const cards = leadsStatsToCards({ fresh: 0, noAnswer: 0, callbacksDue: 0, callbacksLater: 1, today: 1, yesterday: 0 }, outcomes);
  const toCall = cards.find((c) => c.id === "to-call")!;
  assert.equal(toCall.value, "1");
  assert.match(toCall.description, /0 ახალი · 0 არ პასუხობს · 1 გადასარეკი/);
});

test("call-backs that are due turn red; the confirmation rate is the 30-day one shown below", () => {
  const cards = leadsStatsToCards({ fresh: 2, noAnswer: 1, callbacksDue: 3, callbacksLater: 0, today: 4, yesterday: 5 }, outcomes);
  const due = cards.find((c) => c.id === "callbacks-due")!;
  assert.equal(due.value, "3");
  assert.equal(due.tone, "critical");
  assert.equal(cards.find((c) => c.id === "to-call")!.value, "6");
  const rate = cards.find((c) => c.id === "confirmation-rate")!;
  assert.equal(rate.value, "56%");
  assert.equal(rate.title, "დადასტურება, ბოლო 30 დღე");
});

test("nothing decided yet shows a dash, not 0%", () => {
  const cards = leadsStatsToCards({ fresh: 0, noAnswer: 0, callbacksDue: 0, callbacksLater: 0, today: 0, yesterday: 0 }, { days: 30, rate: null, confirmed: 0, cancelled: 0 });
  assert.equal(cards.find((c) => c.id === "confirmation-rate")!.value, "—");
  assert.equal(cards.find((c) => c.id === "to-call")!.description, "ყველა ლიდი დამუშავებულია");
});
