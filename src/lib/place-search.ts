// Suggestions for the "city / village" field: the courier's places that match
// what has been typed so far. Towns come before villages of the same name, and
// a name that starts with the text comes before one that only contains it.

import { normalizePlace, placeLabel, type CourierPlace } from "./courier";

export function searchPlaces<T extends CourierPlace>(places: readonly T[], text: string, limit = 8): T[] {
  const q = normalizePlace(text);
  if (!q) return [];
  const ranked: { place: T; rank: number; label: string }[] = [];
  const seen = new Set<string>();
  for (const place of places) {
    const label = placeLabel(place);
    const name = normalizePlace(place.name);
    const full = normalizePlace(label);
    const rank = name === q || full === q ? 0 : name.startsWith(q) ? 1 : full.startsWith(q) ? 2 : full.includes(q) ? 3 : -1;
    if (rank < 0 || seen.has(full)) continue; // the courier lists a few places twice
    seen.add(full);
    // A town is its own municipality ("ბათუმი"): it goes before villages named alike.
    const town = name === normalizePlace(place.municipality) ? 0 : 0.5;
    ranked.push({ place, rank: rank + town, label });
  }
  return ranked
    .sort((a, b) => a.rank - b.rank || a.label.length - b.label.length || a.label.localeCompare(b.label, "ka"))
    .slice(0, limit)
    .map((r) => r.place);
}
