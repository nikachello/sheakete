import { test } from "node:test";
import assert from "node:assert/strict";
import { formatPhone } from "../src/lib/phone";

test("Georgian mobile numbers are grouped 3-2-2-2", () => {
  assert.equal(formatPhone("555123456"), "555 12 34 56");
  assert.equal(formatPhone("+995555123456"), "+995 555 12 34 56");
  assert.equal(formatPhone("995 555 12-34-56"), "+995 555 12 34 56");
});

test("anything else is shown as typed", () => {
  assert.equal(formatPhone("032 2 12 34 56"), "032 2 12 34 56");
  assert.equal(formatPhone("12345"), "12345");
  assert.equal(formatPhone(null), "");
});
