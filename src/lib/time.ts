// Calendar days in the shop's time zone. Servers run in UTC, so "today" for a
// shop in Tbilisi (UTC+4) starts at 20:00 UTC the previous day.

/** Offset of `tz` from UTC at instant `at`, in minutes (e.g. +240 for Tbilisi). */
export function tzOffsetMinutes(at: Date, tz: string): number {
  const name = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "longOffset" })
    .formatToParts(at)
    .find((p) => p.type === "timeZoneName")?.value ?? "GMT";
  const m = /GMT([+-])(\d{2}):?(\d{2})?/.exec(name);
  if (!m) return 0; // "GMT" = UTC
  const minutes = Number(m[2]) * 60 + Number(m[3] ?? 0);
  return m[1] === "-" ? -minutes : minutes;
}

/** The instant the calendar day containing `at` begins in `tz`. */
export function startOfDayInZone(at: Date, tz: string): Date {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" })
      .formatToParts(at)
      .map((p) => [p.type, p.value]),
  );
  const localMidnightAsUtc = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day));
  // Midnight local = midnight "UTC" minus the zone's offset at that moment.
  // (Re-check the offset at the result for zones that changed offset that day.)
  const guess = localMidnightAsUtc - tzOffsetMinutes(new Date(localMidnightAsUtc), tz) * 60_000;
  return new Date(localMidnightAsUtc - tzOffsetMinutes(new Date(guess), tz) * 60_000);
}

/** [start of today, start of tomorrow) in `tz`. */
export function dayRangeInZone(at: Date, tz: string, dayOffset = 0): { start: Date; end: Date } {
  const shifted = new Date(at.getTime() + dayOffset * 86_400_000);
  const start = startOfDayInZone(shifted, tz);
  // Next local midnight: jump past it and snap back (handles 23/25-hour days).
  const end = startOfDayInZone(new Date(start.getTime() + 36 * 3_600_000), tz);
  return { start, end };
}

/** Calendar year and month (1-12) that instant `at` falls in, in `tz`. */
export function yearMonthInZone(at: Date, tz: string): { year: number; month: number } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "2-digit" })
      .formatToParts(at)
      .map((p) => [p.type, p.value]),
  );
  return { year: Number(parts.year), month: Number(parts.month) };
}

/**
 * [start of month, start of next month) in `tz` for the month containing `at`,
 * shifted by `monthOffset` (-1 = previous month). Also returns which month it is.
 */
export function monthRangeInZone(
  at: Date, tz: string, monthOffset = 0,
): { start: Date; end: Date; year: number; month: number } {
  const here = yearMonthInZone(at, tz);
  const index = here.year * 12 + (here.month - 1) + monthOffset;
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  // Noon UTC on the 1st is the 1st in every zone within ±11h; take that day's start.
  const start = startOfDayInZone(new Date(Date.UTC(year, month - 1, 1, 12)), tz);
  const end = startOfDayInZone(new Date(Date.UTC(year, month, 1, 12)), tz);
  return { start, end, year, month };
}

/** [start of month, start of next month) in `tz` for a given calendar month. */
export function monthBoundsInZone(year: number, month: number, tz: string): { start: Date; end: Date } {
  return {
    start: startOfDayInZone(new Date(Date.UTC(year, month - 1, 1, 12)), tz),
    end: startOfDayInZone(new Date(Date.UTC(year, month, 1, 12)), tz),
  };
}

/** The months (1-12 + year) touched by [start, end], in `tz`. */
export function monthsBetweenInZone(start: Date, end: Date, tz: string): { month: number; year: number }[] {
  const from = yearMonthInZone(start, tz);
  const to = yearMonthInZone(end, tz);
  const months: { month: number; year: number }[] = [];
  for (let i = from.year * 12 + from.month - 1; i <= to.year * 12 + to.month - 1; i++) {
    months.push({ year: Math.floor(i / 12), month: (i % 12) + 1 });
  }
  return months;
}

/** Local calendar date for an <input type="date"> (browser time, not UTC). */
export function dateInputValue(d: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const HOUR = 3_600_000;
export const hoursBetween = (from: Date, to: Date) => (to.getTime() - from.getTime()) / HOUR;
export const daysBetween = (from: Date, to: Date) => hoursBetween(from, to) / 24;
