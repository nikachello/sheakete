// One money format for the whole admin: "1 015.00 ₾", "−31.00 ₾".
// Thousands are split by a space (Georgian style) that never wraps to a new
// line, and a negative amount gets a real minus sign, not a hyphen.
const lari = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function formatMoney(n: number): string {
  const digits = lari.format(Math.abs(n)).replace(/,/g, "\u00a0");
  // -0.004 rounds to 0.00: no minus on a zero.
  const negative = n < 0 && Number(digits.replace(/\D/g, "")) !== 0;
  return `${negative ? "−" : ""}${digits}\u00a0₾`;
}
