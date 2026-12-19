import { test } from "node:test";
import assert from "node:assert/strict";
import { searchPlaces } from "../src/lib/place-search";
import { placeLabel, type CourierPlace } from "../src/lib/courier";

const place = (name: string, municipality: string, id = `${name}-${municipality}`) =>
  ({ id, name, municipality, districtType: "CITY", expressSupported: true }) as unknown as CourierPlace;

const places = [
  place("ბულვანი", "აბაშა"),
  place("ბათუმი", "ბათუმი"),
  place("ბათუმი", "ხულო"), // a village with the town's name
  place("ახალი ბათუმი", "ქობულეთი"),
  place("თბილისი", "თბილისი"),
  place("ბათუმი", "ბათუმი", "dup"), // listed twice by the courier
];

test("the town comes first, then names that start with the text, then ones that contain it", () => {
  const labels = searchPlaces(places, "ბათ").map(placeLabel);
  assert.deepEqual(labels, ["ბათუმი", "ბათუმი, ხულო", "ახალი ბათუმი, ქობულეთი"]);
});

test("empty text suggests nothing; the limit holds; no match is an empty list", () => {
  assert.deepEqual(searchPlaces(places, "  "), []);
  assert.equal(searchPlaces(places, "ბ", 2).length, 2);
  assert.deepEqual(searchPlaces(places, "ქუთაისი"), []);
});
