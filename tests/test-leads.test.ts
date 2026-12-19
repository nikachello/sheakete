import { test } from "node:test";
import assert from "node:assert/strict";
import { isTestName, INCOMING_LEADS } from "../src/lib/test-leads";

test("names that start with test or ტესტ are test leads, in any case", () => {
  for (const n of ["TEST Claude", "test", " Test order", "ტესტი", "ტესტ ნიკა"]) assert.equal(isTestName(n), true, n);
});

test("real names are not", () => {
  for (const n of ["ნინო ბერიძე", "Tamar", "Contest winner", "", null, undefined]) assert.equal(isTestName(n), false, String(n));
});

test("the lead filter leaves both spellings out", () => {
  assert.deepEqual(INCOMING_LEADS.NOT.map((f) => f.customerName.startsWith), ["test", "ტესტ"]);
});
