// Why a parcel came back. Picked when an order is marked refused or returned,
// and counted on Finances, so the cause of lost courier fees is visible.

import { NO_REASON, OTHER_REASON } from "./cancel-reasons";

export const REFUSAL_REASONS = [
  "ტელეფონს არ პასუხობდა",
  "გადაიფიქრა",
  "ფული არ ჰქონდა",
  "მისამართზე არ დახვდა",
  "პროდუქტი არ მოეწონა",
  "არ შეუკვეთავს",
  "სხვაგან იყიდა",
  "დაზიანებული მივიდა",
] as const;

/** Counts per reason, most common first; free text is "other", nothing is "no reason". */
export function countRefusalReasons(reasons: (string | null | undefined)[]): { reason: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const raw of reasons) {
    const r = raw?.trim();
    const key = !r ? NO_REASON : (REFUSAL_REASONS as readonly string[]).includes(r) ? r : OTHER_REASON;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.entries()].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count);
}
