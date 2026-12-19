// The period a report covers: a calendar month, a preset ("last 7 days") or
// two dates. Days are calendar days in the shop's time zone.

import { dayRangeInZone, startOfDayInZone } from "./time";
import { parseYearMonth, type YearMonth } from "./months";
import { addDays } from "./ad-spend";

export const RANGE_PRESETS = ["today", "yesterday", "7d", "30d", "90d"] as const;
export type RangePreset = (typeof RANGE_PRESETS)[number];

export const PRESET_LABELS: Record<RangePreset, string> = {
  today: "დღეს",
  yesterday: "გუშინ",
  "7d": "ბოლო 7 დღე",
  "30d": "ბოლო 30 დღე",
  "90d": "ბოლო 90 დღე",
};

export type Period =
  | { kind: "month"; month: YearMonth | null }
  /** `start` inclusive, `end` exclusive (the start of the day after the last one). */
  | { kind: "range"; start: Date; end: Date; preset: RangePreset | null };

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Noon UTC of a "YYYY-MM-DD" day: the same calendar day in every zone within ±11h. */
function noon(value: string | undefined): Date | null {
  const m = DAY.exec(value ?? "");
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const at = new Date(Date.UTC(y, mo - 1, d, 12));
  // Reject 2026-02-31 and the like.
  return at.getUTCFullYear() === y && at.getUTCMonth() === mo - 1 && at.getUTCDate() === d ? at : null;
}

/**
 * ?range=7d, or ?from=2026-12-01&to=2026-12-20, or ?month=2026-12 (the default).
 * A range never reaches into the future, and swapped dates are put in order.
 */
export function resolvePeriod(
  params: { month?: string; range?: string; from?: string; to?: string },
  now: Date,
  timeZone: string,
): Period {
  const today = dayRangeInZone(now, timeZone);
  const preset = RANGE_PRESETS.find((p) => p === params.range) ?? null;
  if (preset) {
    if (preset === "today") return { kind: "range", start: today.start, end: today.end, preset };
    if (preset === "yesterday") return { kind: "range", ...dayRangeInZone(now, timeZone, -1), preset };
    const days = Number.parseInt(preset, 10);
    return { kind: "range", start: dayRangeInZone(now, timeZone, -(days - 1)).start, end: today.end, preset };
  }

  const a = noon(params.from);
  const b = noon(params.to);
  if (a && b) {
    const [first, last] = a <= b ? [a, b] : [b, a];
    const start = startOfDayInZone(first, timeZone);
    const end = dayRangeInZone(last, timeZone).end;
    if (start < today.end) {
      return { kind: "range", start, end: end > today.end ? today.end : end, preset: null };
    }
  }
  return { kind: "month", month: parseYearMonth(params.month) };
}

/**
 * What a range is compared with: the same number of days right before it.
 * A range that is still running (it includes today) is compared with the
 * same elapsed part of the previous one.
 */
export function rangeWindow(range: { start: Date; end: Date }, now: Date) {
  const partial = now < range.end;
  const end = partial ? now : range.end;
  const length = range.end.getTime() - range.start.getTime();
  const compareStart = new Date(range.start.getTime() - length);
  const compareEnd = partial ? new Date(compareStart.getTime() + (end.getTime() - range.start.getTime())) : range.start;
  return { start: range.start, end, partial, compareStart, compareEnd };
}

/** First and last day of a preset, both included, given today's date in the shop's zone. */
export function presetDays(preset: RangePreset, today: string): { from: string; to: string } {
  if (preset === "today") return { from: today, to: today };
  if (preset === "yesterday") return { from: addDays(today, -1), to: addDays(today, -1) };
  return { from: addDays(today, -(Number.parseInt(preset, 10) - 1)), to: today };
}

/** Whole days in [start, end). */
export const daysIn = (range: { start: Date; end: Date }) =>
  Math.round((range.end.getTime() - range.start.getTime()) / 86_400_000);
