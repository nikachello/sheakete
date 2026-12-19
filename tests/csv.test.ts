import assert from "node:assert/strict";
import { test } from "node:test";
import { toCsv } from "../src/lib/csv";

test("csv: BOM, quoting, money with two decimals, empty cells", () => {
  const out = toCsv(["a", "b", "c"], [["x, y", 5, null], ['say "hi"', 1.005, "ნათურა"]]);
  assert.equal(out, '\uFEFFa,b,c\r\n"x, y",5.00,\r\n"say ""hi""",1.00,ნათურა\r\n');
});
