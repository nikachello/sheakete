import { timingSafeEqual } from "node:crypto";
import { dispatchConversions } from "@/lib/meta/outbox";
import { cleanSiteAnalytics } from "@/services/analytics/site-analytics.service";
import { syncAdSpendIfDue } from "@/services/ads/meta-ads.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const provided = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret ?? ""}`);
  if (!secret || provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  // Ad spend: at most hourly, only once set up; never throws, and runs even
  // if the conversions outbox below is down.
  const adSpend = await syncAdSpendIfDue();
  try {
    try { await cleanSiteAnalytics(); }
    catch { console.error("Site analytics retention cleanup unavailable; Meta processing will continue."); }
    const conversions = await dispatchConversions();
    return Response.json({ ...conversions, adSpend }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Outbox unavailable" }, { status: 503 });
  }
}

export const POST = GET;
