// Small pure helpers for the Today and Leads screens' "is business normal?" signals.

/** Share of decided leads that were confirmed, in % (null when none were decided). */
export function confirmationRate(confirmed: number, cancelled: number): number | null {
  const decided = confirmed + cancelled;
  return decided > 0 ? (confirmed / decided) * 100 : null;
}

/** Hours since `last` (Infinity when there was never one). */
export function hoursSince(last: Date | null, now: Date): number {
  return last ? (now.getTime() - last.getTime()) / 3_600_000 : Infinity;
}

/** True when nothing has come in for longer than the allowed quiet period. */
export function isQuiet(last: Date | null, now: Date, quietHours: number): boolean {
  return hoursSince(last, now) > quietHours;
}

/** Per-day average of a count over `days` days, rounded to one decimal. */
export function dailyAverage(total: number, days: number): number {
  return days > 0 ? Math.round((total / days) * 10) / 10 : 0;
}
