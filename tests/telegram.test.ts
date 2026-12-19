import assert from "node:assert/strict";
import { test } from "node:test";
import { dailySummaryMessage, leadMessage, sendTelegram } from "../src/lib/telegram";

const lead = { id: "abc", customerName: "ნინო", customerPhone: "+995555123456", productTitle: "ნათურა", comboDetails: "2 ცალი", expectedPrice: 64 };

test("leadMessage: the request, what is known about the number, and a link to the call screen", () => {
  assert.equal(leadMessage(lead, null), "ახალი განაცხადი\nნინო\n+995 555 12 34 56\nნათურა, 2 ცალი\n64.00\u00a0₾");
  const known = leadMessage(lead, { blocked: true, blockNote: "ორჯერ არ აიღო", delivered: 1, failed: 2 }, "https://shop.example");
  assert.match(known, /ნომერი შავ სიაშია \(ორჯერ არ აიღო\)/);
  assert.match(known, /ადრე: 1 მიტანილი, 2 უკან მოსული/);
  assert.ok(known.endsWith("https://shop.example/admin/calls?lead=abc"));
  // A first-time buyer gets no history line.
  assert.doesNotMatch(leadMessage(lead, { blocked: false, delivered: 0, failed: 0 }), /ადრე|შავ სია/);
});

test("dailySummaryMessage lists only what needs doing", () => {
  const base = {
    date: "20.12.2026", yesterday: { leads: 5, confirmed: 3, delivered: 2, units: 4, refused: 1, revenue: 128 },
    toCall: 0, callbacksDue: 0, toShip: 0, toShipLate: 0, inTransit: 0, inTransitLate: 0, courierOwes: 0, courierOverdue: 0, stockAlerts: [],
  };
  const quiet = dailySummaryMessage(base);
  assert.match(quiet, /ლიდი: 5 · დადასტურდა: 3/);
  assert.match(quiet, /მიტანილი: 2 შეკვეთა, 4 ერთეული · უარი: 1/);
  assert.match(quiet, /გასაკეთებელი არაფერია\./);
  const busy = dailySummaryMessage({ ...base, toCall: 4, callbacksDue: 1, toShip: 3, toShipLate: 2, inTransit: 6, courierOwes: 250, courierOverdue: 64, stockAlerts: ["ნათურა: დარჩა 3"] }, "https://shop.example");
  assert.match(busy, /დასარეკი: 4 \(1 დათქმული გადარეკვა\)/);
  assert.match(busy, /გასაგზავნი: 3 \(2 დაგვიანებული\)/);
  assert.match(busy, /გზაშია: 6\n/);
  assert.match(busy, /ვადაგადაცილებული/);
  assert.match(busy, /მარაგი: ნათურა: დარჩა 3/);
  assert.ok(busy.endsWith("https://shop.example/admin/today"));
  assert.doesNotMatch(busy, /გასაკეთებელი არაფერია/);
});

test("sendTelegram does nothing until the bot is set up", async () => {
  const saved = { t: process.env.TELEGRAM_BOT_TOKEN, c: process.env.TELEGRAM_CHAT_ID };
  delete process.env.TELEGRAM_BOT_TOKEN; delete process.env.TELEGRAM_CHAT_ID;
  assert.equal(await sendTelegram("x"), false);
  if (saved.t) process.env.TELEGRAM_BOT_TOKEN = saved.t;
  if (saved.c) process.env.TELEGRAM_CHAT_ID = saved.c;
});
