// Why a lead was cancelled. Picked on the cancel dialog and counted on the
// Leads page, so the reason behind lost leads (ad, price or call) is visible.

export const CANCEL_REASONS = [
  "არ შეუკვეთავს",
  "ძვირია",
  "გადაიფიქრა",
  "ვერ დავუკავშირდით",
  "არასწორი ნომერი",
  "დუბლიკატი",
  "ტესტი",
] as const;

export const OTHER_REASON = "სხვა";
export const NO_REASON = "მიზეზი არ არის";

/** The reason as counted: a listed reason, or "other" for free text, or "no reason". */
export function reasonBucket(reason: string | null | undefined): string {
  const r = reason?.trim();
  if (!r) return NO_REASON;
  return (CANCEL_REASONS as readonly string[]).includes(r) ? r : OTHER_REASON;
}

/** Counts per reason, most common first. */
export function countReasons(reasons: (string | null | undefined)[]): { reason: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const r of reasons) {
    const key = reasonBucket(r);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([reason, count]) => ({ reason, count }))
    .sort((a, b) => b.count - a.count);
}
