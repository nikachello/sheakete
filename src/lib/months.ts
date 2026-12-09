const MONTHS = ["იანვარი", "თებერვალი", "მარტი", "აპრილი", "მაისი", "ივნისი", "ივლისი", "აგვისტო", "სექტემბერი", "ოქტომბერი", "ნოემბერი", "დეკემბერი"];

/** "დეკემბერი 2026". */
export const monthName = (year: number, month: number) => `${MONTHS[month - 1]} ${year}`;

/** "2026-12", the ?month= value. */
export const monthKey = (m: { year: number; month: number }) => `${m.year}-${String(m.month).padStart(2, "0")}`;

export type YearMonth = { year: number; month: number };

/** "2026-11" → {2026, 11}; anything else → null. */
export function parseYearMonth(value: string | undefined): YearMonth | null {
  const m = /^(\d{4})-(\d{2})$/.exec(value ?? "");
  if (!m) return null;
  const month = Number(m[2]);
  return month >= 1 && month <= 12 ? { year: Number(m[1]), month } : null;
}

/**
 * The periods to compare. A finished month is compared with the whole
 * previous month; the running month with the same number of days of the
 * previous one (1–9 Dec vs 1–9 Nov), so a half month isn't "down 50%".
 */
export function comparisonWindow(
  selected: { start: Date; end: Date }, previous: { start: Date; end: Date }, now: Date,
): { start: Date; end: Date; partial: boolean; compareStart: Date; compareEnd: Date } {
  const partial = now < selected.end;
  const end = partial ? now : selected.end;
  const elapsed = end.getTime() - selected.start.getTime();
  const compareEnd = partial
    ? new Date(Math.min(previous.start.getTime() + elapsed, previous.end.getTime()))
    : previous.end;
  return { start: selected.start, end, partial, compareStart: previous.start, compareEnd };
}
