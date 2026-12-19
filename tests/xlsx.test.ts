import assert from "node:assert/strict";
import { test } from "node:test";
import { inflateRawSync } from "node:zlib";
import { columnName, sheetName, toXlsx } from "../src/lib/xlsx";

/** Reads a zip made by toXlsx back into path → text. */
function unzip(buf: Buffer): Map<string, string> {
  const files = new Map<string, string>();
  let at = 0;
  while (buf.readUInt32LE(at) === 0x04034b50) {
    const size = buf.readUInt32LE(at + 18), nameLen = buf.readUInt16LE(at + 26);
    const name = buf.subarray(at + 30, at + 30 + nameLen).toString("utf8");
    const data = buf.subarray(at + 30 + nameLen, at + 30 + nameLen + size);
    files.set(name, inflateRawSync(data).toString("utf8"));
    at += 30 + nameLen + size;
  }
  return files;
}

test("columnName and sheetName", () => {
  assert.deepEqual([0, 25, 26, 27, 701, 702].map(columnName), ["A", "Z", "AA", "AB", "ZZ", "AAA"]);
  assert.equal(sheetName("ა/ბ:გ"), "ა ბ გ");
  assert.equal(sheetName("x".repeat(40)).length, 31);
});

test("toXlsx writes every sheet with numbers as numbers and text escaped", () => {
  const files = unzip(toXlsx([
    { name: "ფული", header: ["თარიღი", "თანხა"], rows: [["2026-12-01", 64.5], ["<b> & \"x\"", 3], [null, undefined], ["ჯამი", -26.19999999999999]] },
    { name: "მარაგი", header: ["პროდუქტი"], rows: [] },
  ]));
  assert.deepEqual([...files.keys()].filter((k) => k.startsWith("xl/worksheets/")), ["xl/worksheets/sheet1.xml", "xl/worksheets/sheet2.xml"]);
  assert.match(files.get("xl/workbook.xml")!, /<sheet name="ფული" sheetId="1" r:id="rId1"\/><sheet name="მარაგი" sheetId="2"/);
  const s1 = files.get("xl/worksheets/sheet1.xml")!;
  assert.match(s1, /<c r="A1" t="inlineStr" s="1"><is><t xml:space="preserve">თარიღი<\/t>/);
  assert.match(s1, /<c r="B2" s="2"><v>64.5<\/v><\/c>/); // money: two decimals
  assert.match(s1, /<c r="B3"><v>3<\/v><\/c>/);           // a count stays whole
  assert.match(s1, /&lt;b&gt; &amp; &quot;x&quot;/);
  assert.match(s1, /<row r="4"><\/row>/);
  assert.match(s1, /<c r="B5" s="2"><v>-26.2<\/v><\/c>/); // rounded to the cent                  // empty cells are left out
  assert.match(files.get("[Content_Types].xml")!, /sheet2\.xml/);
});
