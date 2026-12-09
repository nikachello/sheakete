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

const HOUR = 3_600_000;
export const hoursBetween = (from: Date, to: Date) => (to.getTime() - from.getTime()) / HOUR;
export const daysBetween = (from: Date, to: Date) => hoursBetween(from, to) / 24;
