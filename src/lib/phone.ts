// How a phone number is shown (never how it is stored or dialled):
// "555123456" → "555 12 34 56", "+995555123456" → "+995 555 12 34 56".
// Anything that is not a Georgian mobile number is shown as typed.

export function formatPhone(phone: string | null | undefined): string {
  const raw = (phone ?? "").trim();
  const digits = raw.replace(/\D/g, "");
  const local = digits.length === 12 && digits.startsWith("995") ? digits.slice(3) : digits;
  if (local.length !== 9 || !local.startsWith("5")) return raw;
  const grouped = `${local.slice(0, 3)} ${local.slice(3, 5)} ${local.slice(5, 7)} ${local.slice(7)}`;
  return digits.length === 12 ? `+995 ${grouped}` : grouped;
}
