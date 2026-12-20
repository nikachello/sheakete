import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { delayedSms, orderReceivedSms, sendSms, shippedSms, smsMoney, smsParts, smsPhone } from "../src/lib/sms";

const order = { productTitle: "LED ნათურა", comboDetails: "2 ცალი", expectedPrice: 54 };

test("smsPhone: any way a Georgian mobile is typed becomes 995 + 9 digits", () => {
  assert.equal(smsPhone("555 12 34 56"), "995555123456");
  assert.equal(smsPhone("+995 555 12-34-56"), "995555123456");
  assert.equal(smsPhone("995555123456"), "995555123456");
  // Landlines, foreign and broken numbers cannot get an SMS.
  assert.equal(smsPhone("032 212 34 56"), null);
  assert.equal(smsPhone("+44 7700 900123"), null);
  assert.equal(smsPhone("5551234"), null);
  assert.equal(smsPhone(null), null);
});

test("smsMoney drops the .00 to save characters", () => {
  assert.equal(smsMoney(54), "54 ₾");
  assert.equal(smsMoney(54.5), "54.50 ₾");
  assert.equal(smsMoney(53.999), "54 ₾");
});

test("the three order texts, as approved", () => {
  assert.equal(orderReceivedSms(order), "შეკვეთა მიღებულია: LED ნათურა, 2 ცალი, 54 ₾. დასადასტურებლად მალე დაგირეკავთ.");
  assert.equal(shippedSms(order), "თქვენი შეკვეთა LED ნათურა, 2 ცალი გამოგზავნილია, კურიერი უახლოეს დღეებში დაგიკავშირდებათ.");
  assert.equal(delayedSms(), "ბოდიშს გიხდით შეკვეთის დაგვიანებისთვის, კურიერი მალე დაგიკავშირდებათ.");
  // An order without a product title still reads well.
  assert.match(orderReceivedSms({ productTitle: null, comboDetails: null, expectedPrice: 30 }), /მიღებულია: პროდუქტი, 30 ₾/);
});

test("smsParts: Georgian fits 70 per SMS, Latin 160", () => {
  assert.equal(smsParts(""), 0);
  assert.equal(smsParts("ა".repeat(70)), 1);
  assert.equal(smsParts("ა".repeat(71)), 2);
  assert.equal(smsParts("ა".repeat(134)), 2);
  assert.equal(smsParts("a".repeat(160)), 1);
  assert.equal(smsParts("a".repeat(161)), 2);
  assert.equal(smsParts(delayedSms()), 1);
});

const savedKey = process.env.SMSOFFICE_API_KEY;
const savedFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = savedFetch;
  if (savedKey) process.env.SMSOFFICE_API_KEY = savedKey; else delete process.env.SMSOFFICE_API_KEY;
});

test("sendSms does nothing until the key is set", async () => {
  delete process.env.SMSOFFICE_API_KEY;
  globalThis.fetch = (() => { throw new Error("must not be called"); }) as typeof fetch;
  assert.deepEqual(await sendSms("555123456", "x"), { status: "OFF" });
});

test("sendSms posts the number, sender and text, and reads smsoffice's answer", async () => {
  process.env.SMSOFFICE_API_KEY = "test-key";
  let sent: URLSearchParams | undefined;
  globalThis.fetch = (async (_url: string, init: RequestInit) => {
    sent = init.body as URLSearchParams;
    return new Response(JSON.stringify({ Success: true, ErrorCode: 0 }));
  }) as typeof fetch;
  assert.deepEqual(await sendSms("555 12 34 56", "გამარჯობა", "ref123"), { status: "SENT" });
  assert.equal(sent?.get("destination"), "995555123456");
  assert.equal(sent?.get("sender"), "Sheakete");
  assert.equal(sent?.get("content"), "გამარჯობა");
  assert.equal(sent?.get("reference"), "ref123");

  globalThis.fetch = (async () => new Response(JSON.stringify({ Success: false, ErrorCode: 20 }))) as unknown as typeof fetch;
  assert.deepEqual(await sendSms("555123456", "x"), { status: "FAILED", error: "smsoffice-ზე ბალანსი ამოიწურა (კოდი 20)" });

  globalThis.fetch = (async () => { throw new Error("offline"); }) as typeof fetch;
  assert.deepEqual(await sendSms("555123456", "x"), { status: "FAILED", error: "smsoffice-თან კავშირი ვერ დამყარდა" });

  // A bad number never reaches smsoffice.
  globalThis.fetch = (() => { throw new Error("must not be called"); }) as typeof fetch;
  assert.equal((await sendSms("032 212 34 56", "x")).status, "FAILED");
});

test("smsRecipients: one per number, newest name, no blocked or broken numbers", async () => {
  const { smsRecipients } = await import("../src/lib/sms");
  const rows = [
    { id: "2", customerName: "ნინო ბ.", customerPhone: "+995555123456" },
    { id: "1", customerName: "ნინო", customerPhone: "555 12 34 56" },
    { id: "3", customerName: "გიორგი", customerPhone: "599000111" },
    { id: "4", customerName: "ბლოკი", customerPhone: "577000222" },
    { id: "5", customerName: "სახლი", customerPhone: "032 2 123456" },
  ];
  assert.deepEqual(smsRecipients(rows, (p) => p === "995577000222"), [
    { phone: "995555123456", name: "ნინო ბ.", orderId: "2" },
    { phone: "995599000111", name: "გიორგი", orderId: "3" },
  ]);
});

test("parsePhoneList: lines or commas, and says which ones are wrong", async () => {
  const { parsePhoneList } = await import("../src/lib/sms");
  assert.deepEqual(parsePhoneList("555 12 34 56\n+995599000111, 12345\n\n"), {
    valid: ["995555123456", "995599000111"],
    invalid: ["12345"],
  });
});
