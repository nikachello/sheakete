import { timingSafeEqual } from "node:crypto";
import { getDailySummary } from "@/services/today/daily-summary.service";
import { dailySummaryMessage, sendTelegram } from "@/lib/telegram";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Sends the morning summary to the shop's Telegram chat. Called once a day by
 * a scheduler with `Authorization: Bearer CRON_SECRET` (see docs/telegram.md).
 * The response carries no shop data, only whether the message went out.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const provided = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret ?? ""}`);
  if (!secret || provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!process.env.TELEGRAM_BOT_TOKEN || !process.env.TELEGRAM_CHAT_ID) {
    return Response.json({ sent: false, reason: "telegram-not-configured" }, { headers: { "Cache-Control": "no-store" } });
  }
  try {
    const site = process.env.NEXT_PUBLIC_SITE_URL ? new URL(process.env.NEXT_PUBLIC_SITE_URL).origin : undefined;
    const sent = await sendTelegram(dailySummaryMessage(await getDailySummary(), site));
    return Response.json({ sent }, { status: sent ? 200 : 502, headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Summary unavailable" }, { status: 503 });
  }
}

export const POST = GET;
