// Ad spend: pure helpers (no database, no network) so they can be tested.
// Days are "YYYY-MM-DD" strings in the ad account's own day, which compare
// correctly as plain strings.

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export const isDay = (s: string) => DAY_RE.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));

/** `day` moved by `n` calendar days. */
export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Today's date ("YYYY-MM-DD") in the given time zone. */
export function dayInZone(at: Date, timeZone: string): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
}

/** First and last day of a calendar month. */
export function monthDays(year: number, month: number): { since: string; until: string } {
  const mm = String(month).padStart(2, "0");
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return { since: `${year}-${mm}-01`, until: `${year}-${mm}-${String(last).padStart(2, "0")}` };
}

/** "YYYY-MM" of a day. */
export const monthOfDay = (day: string) => day.slice(0, 7);

/** Every "YYYY-MM" touched by the inclusive range. */
export function monthsInRange(since: string, until: string): string[] {
  const out: string[] = [];
  let [y, m] = since.split("-").map(Number);
  const [ey, em] = until.split("-").map(Number);
  while (y < ey || (y === ey && m <= em)) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    if (++m > 12) { m = 1; y++; }
  }
  return out;
}

export const round2 = (n: number) => Math.round(n * 100) / 100;

/** One campaign's spend on one day, as Meta reports it. */
export interface SpendRow {
  day: string;
  campaignId: string;
  campaignName: string;
  /** In the ad account's currency. */
  spend: number;
  currency: string;
}

/**
 * Normalises rows of the Insights API (level=campaign, time_increment=1).
 * Spend arrives as a string; zero-spend rows are dropped.
 */
export function parseInsightRows(rows: unknown[], level: "campaign" | "account" = "campaign"): SpendRow[] {
  const out: SpendRow[] = [];
  for (const raw of rows) {
    const r = raw as Record<string, unknown>;
    const day = String(r.date_start ?? "");
    const campaignId = level === "account" ? "account" : String(r.campaign_id ?? "");
    const spend = Number(r.spend);
    if (!isDay(day) || !campaignId || !Number.isFinite(spend)) {
      throw new Error("Meta-მ მოულოდნელი ფორმატის მონაცემი დააბრუნა");
    }
    if (spend <= 0) continue;
    out.push({
      day,
      campaignId,
      campaignName: String(r.campaign_name ?? campaignId),
      spend,
      currency: String(r.account_currency ?? "USD").toUpperCase(),
    });
  }
  return out;
}

/** Pseudo-campaign for spend Meta reports for the account but not per campaign (e.g. deleted campaigns). */
export const OTHER_CAMPAIGN_ID = "__other__";
export const OTHER_CAMPAIGN_NAME = "სხვა (წაშლილი კამპანიები)";

/**
 * The account-level daily total is the truth for money spent. Any part of it
 * the campaign rows don't explain is added as an OTHER_CAMPAIGN_ID row, so the
 * booked total always equals what Meta charged.
 */
export function withRemainder(campaignRows: SpendRow[], accountRows: SpendRow[]): SpendRow[] {
  const perDay = new Map<string, number>();
  for (const r of campaignRows) perDay.set(r.day, (perDay.get(r.day) ?? 0) + r.spend);
  const out = [...campaignRows];
  for (const a of accountRows) {
    const gap = round2(a.spend - (perDay.get(a.day) ?? 0));
    if (gap >= 0.01) {
      out.push({ day: a.day, campaignId: OTHER_CAMPAIGN_ID, campaignName: OTHER_CAMPAIGN_NAME, spend: gap, currency: a.currency });
    }
  }
  return out;
}

/** Sum of ₾ per "YYYY-MM". */
export function monthTotals(rows: { day: string; spendGel: number }[]): Map<string, number> {
  const totals = new Map<string, number>();
  for (const r of rows) totals.set(monthOfDay(r.day), (totals.get(monthOfDay(r.day)) ?? 0) + r.spendGel);
  for (const [k, v] of totals) totals.set(k, round2(v));
  return totals;
}

export interface ProductAdSpend {
  /** null = campaigns not linked to any product. */
  productId: string | null;
  spendGel: number;
  campaigns: string[];
}

/**
 * Splits spend by the product each campaign advertises.
 * Campaigns without a product go to the `productId: null` bucket.
 */
export function spendByProduct(
  rows: { campaignId: string; spendGel: number }[],
  campaignProduct: Map<string, string | null>,
  campaignName: Map<string, string> = new Map(),
): ProductAdSpend[] {
  const by = new Map<string | null, { spend: number; campaigns: Set<string> }>();
  for (const r of rows) {
    const productId = campaignProduct.get(r.campaignId) ?? null;
    const b = by.get(productId) ?? { spend: 0, campaigns: new Set<string>() };
    b.spend += r.spendGel;
    b.campaigns.add(campaignName.get(r.campaignId) ?? r.campaignId);
    by.set(productId, b);
  }
  return [...by.entries()]
    .map(([productId, b]) => ({ productId, spendGel: round2(b.spend), campaigns: [...b.campaigns] }))
    .sort((a, b) => b.spendGel - a.spendGel);
}

type ProductLike = { productId: string | null; title: string; revenue: number; profit: number };

export type WithAds<P> = P & { adSpend: number; profitAfterAds: number; roas: number | null };

/**
 * Puts each product's ad spend next to its results. A product that was
 * advertised but had no outcomes in the period still gets a row (from
 * `blank`), so money spent on it isn't hidden. Spend on unlinked campaigns
 * is returned separately.
 */
export function attachAdSpend<P extends ProductLike>(
  products: P[],
  ads: { productId: string | null; spendGel: number; title?: string | null }[],
  blank: (productId: string, title: string) => P,
): { rows: WithAds<P>[]; unassigned: number } {
  const spend = new Map<string, number>();
  let unassigned = 0;
  for (const a of ads) {
    if (a.productId) spend.set(a.productId, (spend.get(a.productId) ?? 0) + a.spendGel);
    else unassigned += a.spendGel;
  }
  const all = [...products];
  for (const a of ads) {
    if (a.productId && !all.some((p) => p.productId === a.productId)) {
      all.push(blank(a.productId, a.title ?? a.productId));
    }
  }
  const rows = all.map((p) => {
    const adSpend = round2(p.productId ? spend.get(p.productId) ?? 0 : 0);
    return { ...p, adSpend, profitAfterAds: round2(p.profit - adSpend), roas: adSpend > 0 ? p.revenue / adSpend : null };
  });
  return { rows, unassigned: round2(unassigned) };
}

/** "act_123" or "123" → "act_123"; anything else → null. */
export function normaliseAdAccountId(id: string): string | null {
  const m = /^(?:act_)?(\d{5,25})$/.exec(id.trim());
  return m ? `act_${m[1]}` : null;
}
