import { RANGE_PRESETS, daysIn, rangeWindow, resolvePeriod, type RangePreset } from "../periods";
import { addDays } from "../ad-spend";

const TZ = "Asia/Tbilisi";
/** Page views are kept for 90 days (see cleanSiteAnalytics), so nothing older can be reported. */
export const RETENTION_DAYS = 90;

export function tbilisiDate(date: Date) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

/**
 * The days a report covers and the equally long stretch before it.
 * ?range=today|yesterday|7d|30d|90d or ?from=&to=; anything else is the last 7 days.
 * `start` is included, `end` is not. A range that includes today ends now, and is
 * compared with the same elapsed part of the stretch before.
 */
export function reportRange(params: { range?: string; from?: string; to?: string } = {}, now = new Date()) {
  // Links saved before the shared picker said ?range=7 and ?range=30.
  const asked = params.range === "7" || params.range === "30" ? `${params.range}d` : params.range;
  const today = tbilisiDate(now);
  const oldest = addDays(today, -(RETENTION_DAYS - 1));
  const from = params.from && params.from < oldest ? oldest : params.from;
  const resolved = resolvePeriod({ range: asked, from, to: params.to }, now, TZ);
  const period = resolved.kind === "range" ? resolved : resolvePeriod({ range: "7d" }, now, TZ) as Extract<typeof resolved, { kind: "range" }>;
  const win = rangeWindow(period, now);
  return {
    range: period.preset as RangePreset | null,
    from: tbilisiDate(period.start),
    to: tbilisiDate(new Date(period.end.getTime() - 1)),
    days: daysIn(period),
    start: win.start,
    end: win.end,
    compareStart: win.compareStart,
    compareEnd: win.compareEnd,
    today,
    oldest,
  };
}

export { RANGE_PRESETS };

export function conversionRate(convertedSessions: number, sessions: number) {
  return sessions > 0 ? (convertedSessions / sessions) * 100 : 0;
}
