// SMS to customers, sent through smsoffice.ge.
// The texts are built here (pure, tested); sending is one call that does
// nothing until the API key is set, so no text can go out by accident.
// API: https://www.smsoffice.ge/integration/

const SEND_URL = "https://smsoffice.ge/api/v2/send/";

// ── Phone numbers ────────────────────────────

/**
 * The number as smsoffice wants it: "995" + the 9-digit mobile number.
 * "555 12 34 56", "+995555123456" and "995555123456" all give "995555123456".
 * Null for anything that is not a Georgian mobile number (smsoffice only sends to those).
 */
export function smsPhone(phone: string | null | undefined): string | null {
  const digits = (phone ?? "").replace(/\D/g, "");
  const local = digits.length === 12 && digits.startsWith("995") ? digits.slice(3) : digits;
  return local.length === 9 && local.startsWith("5") ? `995${local}` : null;
}

// ── Texts (approved by the owner, 20.12.2026) ────────────────────────────

/** "54 ₾", "54.50 ₾": short, because every character in an SMS costs. */
export function smsMoney(n: number): string {
  const rounded = Math.round(n * 100) / 100;
  return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(2)} ₾`;
}

export interface SmsOrder {
  productTitle: string | null;
  comboDetails: string | null;
  expectedPrice: number;
}

function product(order: SmsOrder): string {
  return [order.productTitle, order.comboDetails].filter(Boolean).join(", ") || "პროდუქტი";
}

/** Right after the order form. */
export function orderReceivedSms(order: SmsOrder): string {
  return `შეკვეთა მიღებულია: ${product(order)}, ${smsMoney(order.expectedPrice)}. დასადასტურებლად მალე დაგირეკავთ.`;
}

/** When the order is marked as shipped. */
export function shippedSms(order: SmsOrder): string {
  return `თქვენი შეკვეთა ${product(order)} გამოგზავნილია, კურიერი უახლოეს დღეებში დაგიკავშირდებათ.`;
}

/** Sent by hand when the courier is late. */
export function delayedSms(): string {
  return "ბოდიშს გიხდით შეკვეთის დაგვიანებისთვის, კურიერი მალე დაგიკავშირდებათ.";
}

/**
 * How many SMS a text uses, so the cost can be shown before sending.
 * Georgian letters are Unicode: 70 characters fit in one SMS, 67 per part
 * when the text is longer. Plain Latin text fits 160, or 153 per part.
 */
export function smsParts(text: string): number {
  if (!text) return 0;
  const unicode = /[^\x20-\x7E\n\r]/.test(text);
  const [single, part] = unicode ? [70, 67] : [160, 153];
  const length = [...text].length;
  return length <= single ? 1 : Math.ceil(length / part);
}

// ── Sending ────────────────────────────

/** smsoffice's error codes, in plain words for the SMS log. */
const ERRORS: Record<number, string> = {
  10: "ნომერი არ არის ქართული",
  20: "smsoffice-ზე ბალანსი ამოიწურა",
  40: "ტექსტი ძალიან გრძელია",
  75: "ნომერმა SMS-ები დაბლოკა",
  76: "ნომერი არასწორია",
  77: "ნომერი არასწორია ან SMS-ები დაბლოკილი აქვს",
  80: "API გასაღები არასწორია",
  110: "გამგზავნის სახელი არასწორია",
  120: "smsoffice-ზე API ჩართული არ არის",
  150: "გამგზავნის სახელი არ არის რეგისტრირებული",
  [-100]: "smsoffice დროებით აგვიანებს, სცადეთ მოგვიანებით",
};

export type SmsResult =
  | { status: "SENT" }
  | { status: "FAILED"; error: string }
  | { status: "OFF" }; // no API key yet: nothing was sent

/**
 * Hands one SMS to smsoffice. Never throws.
 * `reference` (up to 20 characters) lets smsoffice report back whether it was delivered.
 */
export async function sendSms(phone: string, text: string, reference?: string): Promise<SmsResult> {
  const key = process.env.SMSOFFICE_API_KEY;
  if (!key) return { status: "OFF" };
  const destination = smsPhone(phone);
  if (!destination) return { status: "FAILED", error: ERRORS[76] };

  const body = new URLSearchParams({
    key,
    destination,
    sender: process.env.SMS_SENDER || "Sheakete",
    content: text,
  });
  if (reference) body.set("reference", reference.slice(0, 20));

  try {
    const response = await fetch(SEND_URL, {
      method: "POST", signal: AbortSignal.timeout(8000),
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
    const result = (await response.json().catch(() => null)) as { Success?: boolean; ErrorCode?: number; Message?: string } | null;
    if (result?.Success && result.ErrorCode === 0) return { status: "SENT" };
    const code = result?.ErrorCode;
    const error = (code !== undefined && ERRORS[code]) || result?.Message || `smsoffice-მა უარი თქვა (HTTP ${response.status})`;
    return { status: "FAILED", error: code !== undefined ? `${error} (კოდი ${code})` : error };
  } catch {
    return { status: "FAILED", error: "smsoffice-თან კავშირი ვერ დამყარდა" };
  }
}

// ── Choosing people for a custom SMS ────────────────────────────

/** The most a custom SMS may be: smsoffice's limit is 1000 characters. */
export const SMS_MAX_LENGTH = 1000;

export interface SmsRecipient {
  phone: string; // "995555123456"
  name: string | null;
  orderId: string | null;
}

/**
 * One recipient per phone number, in the order given (newest order first, so
 * the latest name is used). Numbers that can't get an SMS and blacklisted ones are left out.
 */
export function smsRecipients(
  rows: readonly { id: string | null; customerName: string | null; customerPhone: string }[],
  isBlocked: (phone: string) => boolean = () => false,
): SmsRecipient[] {
  const seen = new Set<string>();
  const out: SmsRecipient[] = [];
  for (const row of rows) {
    const phone = smsPhone(row.customerPhone);
    if (!phone || seen.has(phone) || isBlocked(phone)) continue;
    seen.add(phone);
    out.push({ phone, name: row.customerName, orderId: row.id });
  }
  return out;
}

/** Numbers typed or pasted by hand, one per line or separated by commas. */
export function parsePhoneList(text: string): { valid: string[]; invalid: string[] } {
  const valid: string[] = [];
  const invalid: string[] = [];
  for (const piece of text.split(/[\n,;]+/).map((p) => p.trim()).filter(Boolean)) {
    const phone = smsPhone(piece);
    if (phone) valid.push(phone); else invalid.push(piece);
  }
  return { valid, invalid };
}
