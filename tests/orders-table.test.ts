import { test } from "node:test";
import assert from "node:assert/strict";
import { orderCode } from "../src/lib/order-code";

test("the order number is the first six characters of the id, upper case", () => {
  assert.equal(orderCode("3f9a1c2e-85d2-44f1-81ac-5d21f146eff4"), "#3F9A1C");
  assert.equal(orderCode("ab-cd-ef-12"), "#ABCDEF");
});
