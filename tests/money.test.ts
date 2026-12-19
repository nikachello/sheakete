import { test } from "node:test";
import assert from "node:assert/strict";
import { formatMoney } from "../src/lib/money";

const NBSP = "\u00a0";

test("thousands are split by a non-breaking space, two decimals, lari sign", () => {
  assert.equal(formatMoney(1015), `1${NBSP}015.00${NBSP}₾`);
  assert.equal(formatMoney(59), `59.00${NBSP}₾`);
  assert.equal(formatMoney(1234567.891), `1${NBSP}234${NBSP}567.89${NBSP}₾`);
});

test("negative amounts use a real minus, and a rounded zero has none", () => {
  assert.equal(formatMoney(-31), `−31.00${NBSP}₾`);
  assert.equal(formatMoney(-0.004), `0.00${NBSP}₾`);
  assert.equal(formatMoney(0), `0.00${NBSP}₾`);
});
