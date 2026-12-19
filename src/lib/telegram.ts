// Telegram messages to the shop's own chat. The texts are built here (pure,
// tested); sending is one call that does nothing until the bot is set up.

import { formatMoney } from "./money";
import { formatPhone } from "./phone";

/** Sends a plain-text message to the shop's chat. Never throws; false when not set up or not delivered. */
export async function sendTelegram(text: string): Promise<boolean> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return false;
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST", signal: AbortSignal.timeout(5000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text: text.slice(0, 4000), disable_web_page_preview: true }),
    });
    return response.ok;
  } catch {
    return false;
  }
}

export interface LeadNotice {
  id: string;
  customerName: string;
  customerPhone: string;
  productTitle: string | null;
  comboDetails: string | null;
  expectedPrice: number;
}

/** What is already known about the number that left the request. */
export interface BuyerNotice {
  blocked: boolean;
  blockNote?: string;
  delivered: number;
  failed: number;
}

/** A new request from the site: who, what, how much, what we know about the number, and a link to call. */
export function leadMessage(lead: LeadNotice, buyer: BuyerNotice | null, site?: string): string {
  const lines = [
    "ახალი განაცხადი",
    lead.customerName,
    formatPhone(lead.customerPhone),
    [lead.productTitle, lead.comboDetails].filter(Boolean).join(", "),
    formatMoney(lead.expectedPrice),
  ];
  if (buyer?.blocked) lines.push(`ყურადღება: ნომერი შავ სიაშია${buyer.blockNote ? ` (${buyer.blockNote})` : ""}`);
  if (buyer && (buyer.delivered > 0 || buyer.failed > 0)) {
    lines.push(`ადრე: ${buyer.delivered} მიტანილი, ${buyer.failed} უკან მოსული`);
  }
  if (site) lines.push(`${site}/admin/calls?lead=${lead.id}`);
  return lines.filter(Boolean).join("\n");
}

export interface DailySummary {
  /** "20.12.2026" */
  date: string;
  yesterday: { leads: number; confirmed: number; delivered: number; units: number; refused: number; revenue: number };
  toCall: number;
  callbacksDue: number;
  toShip: number;
  toShipLate: number;
  inTransit: number;
  inTransitLate: number;
  courierOwes: number;
  courierOverdue: number;
  stockAlerts: string[];
}

/** The morning message: what happened yesterday and what needs doing today. Empty lines are left out. */
export function dailySummaryMessage(s: DailySummary, site?: string): string {
  const y = s.yesterday;
  const todo = [
    s.toCall > 0 && `დასარეკი: ${s.toCall}${s.callbacksDue > 0 ? ` (${s.callbacksDue} დათქმული გადარეკვა)` : ""}`,
    s.toShip > 0 && `გასაგზავნი: ${s.toShip}${s.toShipLate > 0 ? ` (${s.toShipLate} დაგვიანებული)` : ""}`,
    s.inTransit > 0 && `გზაშია: ${s.inTransit}${s.inTransitLate > 0 ? ` (${s.inTransitLate} ზედმეტად დიდხანს)` : ""}`,
    s.courierOwes > 0 && `კურიერს აქვს ჩასარიცხი: ${formatMoney(s.courierOwes)}${s.courierOverdue > 0 ? ` (${formatMoney(s.courierOverdue)} ვადაგადაცილებული)` : ""}`,
    ...s.stockAlerts.map((a) => `მარაგი: ${a}`),
  ].filter(Boolean);
  return [
    `დილის შეჯამება, ${s.date}`,
    "",
    "გუშინ",
    `ლიდი: ${y.leads} · დადასტურდა: ${y.confirmed}`,
    `მიტანილი: ${y.delivered} შეკვეთა, ${y.units} ერთეული · უარი: ${y.refused}`,
    `შემოსავალი: ${formatMoney(y.revenue)}`,
    "",
    "დღეს",
    ...(todo.length ? todo : ["გასაკეთებელი არაფერია."]),
    ...(site ? ["", `${site}/admin/today`] : []),
  ].join("\n");
}
