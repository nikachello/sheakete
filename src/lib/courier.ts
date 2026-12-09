// Courier pricing: client-safe pure logic (no database).
//   place  ──(place type + origin)──▶ zone
//   zone + parcel weight + speed ──(rate grid)──▶ delivery fee
// A refused / returned parcel costs the same as its delivery fee.
import type { CourierZone } from "@prisma-client";

export const ZONES: readonly CourierZone[] = [
  "SAME_CITY", "LOCAL_VILLAGE", "OTHER_CITY", "OTHER_VILLAGE", "MOUNTAIN_CITY", "MOUNTAIN_VILLAGE",
];

export const ZONE_LABELS: Record<CourierZone, string> = {
  SAME_CITY: "იგივე ქალაქი",
  LOCAL_VILLAGE: "ადგილობრივ სოფელში",
  OTHER_CITY: "სხვა ქალაქში",
  OTHER_VILLAGE: "სხვა სოფელში",
  MOUNTAIN_CITY: "მთის ქალაქში",
  MOUNTAIN_VILLAGE: "მთის სოფელში",
};

export interface CourierPlace {
  id: string;
  municipality: string;
  name: string;
  districtType: number;
  expressSupported: boolean;
}

export interface CourierRateRow {
  zone: CourierZone;
  maxWeightKg: number;
  standardFee: number;
  expressFee: number;
}

/** Case/space-insensitive key; ignores a leading "ქ." / "ქალაქი". */
export function normalizePlace(s: string | null | undefined): string {
  return (s ?? "").trim().toLowerCase().replace(/^(ქალაქი|ქ\.)\s*/u, "").replace(/\s+/g, " ");
}

/**
 * The courier's place types:
 *   1 Tbilisi city · 2 Tbilisi region · 3 regional city · 4 regional village
 *   5 mountain zone (town) · 6 mountain-zone village
 * Zones are relative to where parcels are sent from, so nothing assumes Tbilisi.
 */
export function zoneFor(place: Pick<CourierPlace, "municipality" | "districtType">, originMunicipality: string): CourierZone {
  const isTown = place.districtType === 1 || place.districtType === 3 || place.districtType === 5;
  if (normalizePlace(place.municipality) === normalizePlace(originMunicipality)) {
    return isTown ? "SAME_CITY" : "LOCAL_VILLAGE";
  }
  const mountain = place.districtType === 5 || place.districtType === 6;
  if (mountain) return isTown ? "MOUNTAIN_CITY" : "MOUNTAIN_VILLAGE";
  return isTown ? "OTHER_CITY" : "OTHER_VILLAGE";
}

/** "ბულვანი, აბაშა" — village names repeat across municipalities, so both are shown. */
export function placeLabel(place: Pick<CourierPlace, "municipality" | "name">): string {
  return normalizePlace(place.name) === normalizePlace(place.municipality) ? place.name : `${place.name}, ${place.municipality}`;
}

/**
 * Finds the place for typed text: an exact label ("ბულვანი, აბაშა") always wins;
 * a bare name only when unambiguous, preferring the town over same-named villages.
 */
export function findPlace<T extends CourierPlace>(places: readonly T[], text: string): T | null {
  const key = normalizePlace(text);
  if (!key) return null;
  const byLabel = places.filter((p) => normalizePlace(placeLabel(p)) === key);
  if (byLabel.length) {
    // The courier lists a few places twice under one label. Same type → same
    // price, so merge (express only if every copy allows it); different types
    // (e.g. mountain vs regular village) can't be priced safely → no match.
    if (byLabel.some((p) => p.districtType !== byLabel[0].districtType)) return null;
    return byLabel.length === 1
      ? byLabel[0]
      : { ...byLabel[0], expressSupported: byLabel.every((p) => p.expressSupported) };
  }
  const byName = places.filter((p) => normalizePlace(p.name) === key);
  if (byName.length === 1) return byName[0];
  const town = byName.filter((p) => normalizePlace(p.municipality) === key);
  return town.length === 1 ? town[0] : null;
}

export interface Quote {
  zone: CourierZone;
  fee: number;
  /** Bracket bounds, for the hint line: (minKg, maxKg]. */
  minKg: number;
  maxKg: number;
  express: boolean;
}

/** Price for a zone/weight/speed, or null when the weight is above every bracket. */
export function quote(
  rates: readonly CourierRateRow[], zone: CourierZone, weightKg: number, express: boolean,
): Quote | null {
  const brackets = rates.filter((r) => r.zone === zone).sort((a, b) => a.maxWeightKg - b.maxWeightKg);
  const w = Number.isFinite(weightKg) && weightKg > 0 ? weightKg : 0;
  for (let i = 0; i < brackets.length; i++) {
    const r = brackets[i];
    // Tiny epsilon: 3.5 entered as 3.4999999 from float math still lands in 0.1–3.5.
    if (w <= r.maxWeightKg + 1e-9) {
      return {
        zone, express,
        fee: express ? r.expressFee : r.standardFee,
        minKg: i === 0 ? 0 : brackets[i - 1].maxWeightKg,
        maxKg: r.maxWeightKg,
      };
    }
  }
  return null;
}

/** Parcel weight: unit weight × quantity, rounded to grams. */
export function parcelWeight(unitWeightKg: number, quantity: number): number {
  return Math.round(unitWeightKg * Math.max(1, quantity) * 1000) / 1000;
}
