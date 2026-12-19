// Dates for the admin, as "08.12.2026 17:36".
//
// Browsers ship little or no Georgian date data, so toLocaleString("ka-GE") falls back
// to US "12/08/2026 05:36 PM" on the client while the server prints Georgian. These
// helpers build the text from numeric parts in the shop's zone, so both sides agree.

const ZONE = "Asia/Tbilisi";

const parts = new Intl.DateTimeFormat("en-GB", {
  timeZone: ZONE,
  year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

function pick(d: Date | string | number) {
  const p = Object.fromEntries(parts.formatToParts(new Date(d)).map((x) => [x.type, x.value]));
  return p as Record<"year" | "month" | "day" | "hour" | "minute", string>;
}

/** "08.12.2026", or "08.12" without the year. */
export function formatDate(d: Date | string | number, { year = true }: { year?: boolean } = {}): string {
  const p = pick(d);
  return year ? `${p.day}.${p.month}.${p.year}` : `${p.day}.${p.month}`;
}

/** "08.12.2026 17:36", or "08.12 17:36" without the year. */
export function formatDateTime(d: Date | string | number, { year = true }: { year?: boolean } = {}): string {
  const p = pick(d);
  return `${formatDate(d, { year })} ${p.hour}:${p.minute}`;
}
