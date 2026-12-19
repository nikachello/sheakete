// Minimal CSV writer for exports opened in Excel or Google Sheets.

const cell = (v: unknown): string => {
  if (v == null) return "";
  const s = typeof v === "number" ? (Number.isFinite(v) ? v.toFixed(2) : "") : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Rows to CSV text, with a byte-order mark so Excel reads Georgian text as UTF-8. */
export function toCsv(header: string[], rows: unknown[][]): string {
  return "\uFEFF" + [header, ...rows].map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}
