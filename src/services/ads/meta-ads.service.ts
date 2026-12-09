// Meta ad spend: pulls daily spend per campaign from the Marketing API,
// converts it to ₾ at the NBG rate, and books each month's total as one
// automatic MARKETING expense paid by the founder (company owes it back) or
// by the company bank — the `metaAdsPayer` setting.
import { BankTransactionType, ExpenseType, FounderLoanType, type Prisma } from "@prisma-client";
import { prisma } from "@/lib/prisma";
import { getSettings } from "@/services/settings/settings.service";
import { nbgRate } from "@/services/ads/nbg-rate";
import {
  addDays,
  dayInZone,
  isDay,
  monthDays,
  monthsInRange,
  normaliseAdAccountId,
  parseInsightRows,
  round2,
  spendByProduct,
  withRemainder,
  type ProductAdSpend,
  type SpendRow,
} from "@/lib/ad-spend";

const SOURCE = "meta";
/** Meta keeps correcting the last few days; each scheduled run re-reads them. */
const LOOKBACK_DAYS = 7;
/** Scheduled runs at most this often. */
const SYNC_EVERY_MINUTES = 60;
const MAX_RANGE_DAYS = 62;
export const AUTO_EXPENSE_PREFIX = "meta-ads:";
const AUTO_EXPENSE_NOTE = "Meta რეკლამა (ავტომატური)";

/** A problem the admin can fix (shown as is). */
export class AdSyncError extends Error {}

type Config = { account: string; token: string; version: string; timeZone: string; payer: "founder" | "company" };

async function config(): Promise<Config | { missing: string }> {
  const s = await getSettings();
  const account = normaliseAdAccountId(s.metaAdAccountId);
  const token = process.env.META_ADS_ACCESS_TOKEN;
  const version = process.env.META_GRAPH_API_VERSION;
  if (!account) return { missing: "რეკლამის ანგარიშის ID არ არის მითითებული" };
  if (!token) return { missing: "სერვერზე META_ADS_ACCESS_TOKEN არ არის დაყენებული" };
  if (!version || !/^v\d+\.0$/.test(version)) return { missing: "სერვერზე META_GRAPH_API_VERSION არ არის დაყენებული" };
  return { account, token, version, timeZone: s.timeZone, payer: s.metaAdsPayer };
}

/** All pages of an Insights query. The token is never put in errors or logs. */
async function insights(c: Config, level: "campaign" | "account", since: string, until: string): Promise<unknown[]> {
  const params = new URLSearchParams({
    level,
    time_increment: "1",
    time_range: JSON.stringify({ since, until }),
    fields: level === "campaign" ? "campaign_id,campaign_name,spend,account_currency" : "spend,account_currency",
    limit: "500",
  });
  let url: string | null = `https://graph.facebook.com/${c.version}/${c.account}/insights?${params}`;
  const rows: unknown[] = [];
  for (let page = 0; url && page < 50; page++) {
    const res: Response = await fetch(url, {
      headers: { Authorization: `Bearer ${c.token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    const body = (await res.json().catch(() => ({}))) as {
      data?: unknown[];
      paging?: { next?: string };
      error?: { message?: string; code?: number };
    };
    if (!res.ok || body.error) {
      const code = body.error?.code;
      const hint = code === 190 ? " — ტოკენი ვადაგასულია ან არასწორია"
        : code === 200 || code === 10 ? " — ტოკენს ads_read უფლება ან ანგარიშზე წვდომა აკლია"
        : code === 17 || code === 4 ? " — Meta-ს ლიმიტი, მოგვიანებით სცადეთ"
        : "";
      throw new AdSyncError(`Meta-ს შეცდომა ${code ?? res.status}${hint}`);
    }
    rows.push(...(body.data ?? []));
    // `next` carries the token Meta echoes back; it is only ever fetched, never stored.
    url = body.paging?.next ?? null;
  }
  return rows;
}

/** Rates for every (currency, day), reusing ones already stored. */
async function ratesFor(rows: SpendRow[], since: string, until: string): Promise<Map<string, number>> {
  const key = (cur: string, day: string) => `${cur}|${day}`;
  const known = new Map<string, number>();
  const stored = await prisma.adSpendDay.findMany({
    where: { day: { gte: since, lte: until } },
    select: { day: true, currency: true, rate: true },
    distinct: ["currency", "day"],
  });
  for (const s of stored) known.set(key(s.currency, s.day), s.rate);
  for (const r of rows) {
    const k = key(r.currency, r.day);
    if (!known.has(k)) known.set(k, await nbgRate(r.currency, r.day));
  }
  return known;
}

/**
 * Makes the month's automatic expense match the synced spend, and pins its
 * payment to the configured payer (founder loan or bank OUT, never both).
 */
async function bookMonth(tx: Prisma.TransactionClient, ym: string, payer: Config["payer"]) {
  const [year, month] = ym.split("-").map(Number);
  const { since, until } = monthDays(year, month);
  const sum = await tx.adSpendDay.aggregate({ where: { day: { gte: since, lte: until } }, _sum: { spendGel: true } });
  const amount = round2(sum._sum.spendGel ?? 0);
  const reference = `${AUTO_EXPENSE_PREFIX}${ym}`;
  const existing = await tx.expense.findFirst({
    where: { reference },
    include: { bankTransaction: true, founderLoan: true },
  });

  if (amount <= 0) {
    if (existing) {
      await tx.bankTransaction.deleteMany({ where: { expenseId: existing.id } });
      await tx.founderLoanTransaction.deleteMany({ where: { expenseId: existing.id } });
      await tx.expense.delete({ where: { id: existing.id } });
    }
    return;
  }

  const expense = existing
    ? await tx.expense.update({ where: { id: existing.id }, data: { amount, paidFromBank: payer === "company" } })
    : await tx.expense.create({
        data: {
          type: ExpenseType.MARKETING, amount, month, year, reference,
          description: AUTO_EXPENSE_NOTE, paidFromBank: payer === "company",
        },
      });

  if (payer === "company") {
    await tx.founderLoanTransaction.deleteMany({ where: { expenseId: expense.id } });
    if (existing?.bankTransaction) {
      await tx.bankTransaction.update({ where: { id: existing.bankTransaction.id }, data: { amount } });
    } else {
      await tx.bankTransaction.create({
        data: { amount, type: BankTransactionType.OUT, expenseId: expense.id, note: AUTO_EXPENSE_NOTE },
      });
    }
  } else {
    await tx.bankTransaction.deleteMany({ where: { expenseId: expense.id } });
    if (existing?.founderLoan) {
      await tx.founderLoanTransaction.update({ where: { id: existing.founderLoan.id }, data: { amount } });
    } else {
      await tx.founderLoanTransaction.create({
        data: { amount, type: FounderLoanType.COMPANY_OWES_FOUNDER, expenseId: expense.id, note: AUTO_EXPENSE_NOTE },
      });
    }
  }
}

export type SyncResult = { since: string; until: string; rows: number; totalGel: number };

/**
 * Re-reads [since, until] (default: the last LOOKBACK_DAYS) and replaces the
 * stored days of that window, then re-books every month it touches.
 */
export async function syncAdSpend(range?: { since: string; until: string }): Promise<SyncResult> {
  const c = await config();
  if ("missing" in c) throw new AdSyncError(c.missing);

  const today = dayInZone(new Date(), c.timeZone);
  const since = range?.since ?? addDays(today, -(LOOKBACK_DAYS - 1));
  const until = range && range.until < today ? range.until : today;
  if (!isDay(since) || !isDay(until) || since > until) throw new AdSyncError("არასწორი პერიოდი");
  if (since < addDays(until, -MAX_RANGE_DAYS)) throw new AdSyncError(`ერთ ჯერზე მაქსიმუმ ${MAX_RANGE_DAYS} დღე`);

  const now = new Date();
  await prisma.adSync.upsert({ where: { id: SOURCE }, create: { id: SOURCE, lastRunAt: now }, update: { lastRunAt: now } });

  try {
    const [campaignRaw, accountRaw] = await Promise.all([
      insights(c, "campaign", since, until),
      insights(c, "account", since, until),
    ]);
    const rows = withRemainder(parseInsightRows(campaignRaw), parseInsightRows(accountRaw, "account"));
    const rates = await ratesFor(rows, since, until);
    const data = rows.map((r) => {
      const rate = rates.get(`${r.currency}|${r.day}`)!;
      return { ...r, rate, spendGel: round2(r.spend * rate) };
    });
    const names = new Map(data.map((r) => [r.campaignId, r.campaignName]));

    await prisma.$transaction(async (tx) => {
      await tx.adSpendDay.deleteMany({ where: { day: { gte: since, lte: until } } });
      if (data.length) await tx.adSpendDay.createMany({ data });
      for (const [id, name] of names) {
        // Keeps the product link; only the name follows Meta.
        await tx.adCampaign.upsert({ where: { id }, create: { id, name }, update: { name } });
      }
      for (const ym of monthsInRange(since, until)) await bookMonth(tx, ym, c.payer);
    }, { timeout: 30_000 });

    await prisma.adSync.update({ where: { id: SOURCE }, data: { lastOkAt: new Date(), lastError: null } });
    return { since, until, rows: data.length, totalGel: round2(data.reduce((s, r) => s + r.spendGel, 0)) };
  } catch (e) {
    const message = e instanceof AdSyncError ? e.message : "სინქრონიზაცია ვერ მოხერხდა";
    if (!(e instanceof AdSyncError)) console.error("Meta ad spend sync failed:", e);
    await prisma.adSync.update({ where: { id: SOURCE }, data: { lastError: message } }).catch(() => {});
    throw e instanceof AdSyncError ? e : new AdSyncError(message);
  }
}

/** For the scheduler: runs at most hourly and only when set up. Never throws. */
export async function syncAdSpendIfDue(): Promise<{ ran: boolean; error?: string }> {
  try {
    const c = await config();
    if ("missing" in c) return { ran: false };
    const state = await prisma.adSync.findUnique({ where: { id: SOURCE } });
    if (state?.lastRunAt && Date.now() - state.lastRunAt.getTime() < SYNC_EVERY_MINUTES * 60_000) return { ran: false };
    await syncAdSpend();
    return { ran: true };
  } catch (e) {
    return { ran: true, error: e instanceof Error ? e.message : "error" };
  }
}

export type AdSyncStatus = {
  configured: boolean;
  missing: string | null;
  lastRunAt: string | null;
  lastOkAt: string | null;
  lastError: string | null;
  /** Months with a hand-entered MARKETING expense next to the automatic one (double counted). */
  overlapMonths: string[];
};

export async function adSyncStatus(): Promise<AdSyncStatus> {
  const [c, state, auto] = await Promise.all([
    config(),
    prisma.adSync.findUnique({ where: { id: SOURCE } }),
    prisma.expense.findMany({
      where: { type: ExpenseType.MARKETING, reference: { startsWith: AUTO_EXPENSE_PREFIX } },
      select: { month: true, year: true },
    }),
  ]);
  const manual = auto.length
    ? await prisma.expense.findMany({
        where: {
          type: ExpenseType.MARKETING,
          isVirtual: false,
          OR: [{ reference: null }, { NOT: { reference: { startsWith: AUTO_EXPENSE_PREFIX } } }],
        },
        select: { month: true, year: true },
      })
    : [];
  const autoMonths = new Set(auto.map((e) => `${e.year}-${String(e.month).padStart(2, "0")}`));
  const overlapMonths = [...new Set(manual.map((e) => `${e.year}-${String(e.month).padStart(2, "0")}`))]
    .filter((m) => autoMonths.has(m))
    .sort();
  return {
    configured: !("missing" in c),
    missing: "missing" in c ? c.missing : null,
    lastRunAt: state?.lastRunAt?.toISOString() ?? null,
    lastOkAt: state?.lastOkAt?.toISOString() ?? null,
    lastError: state?.lastError ?? null,
    overlapMonths,
  };
}

export type AdCampaignRow = {
  id: string;
  name: string;
  productId: string | null;
  productTitle: string | null;
  lastDay: string | null;
  spend30: number;
};

/** Campaigns with their product link, the most recently active first. */
export async function listAdCampaigns(timeZone: string): Promise<AdCampaignRow[]> {
  const since = addDays(dayInZone(new Date(), timeZone), -29);
  const [campaigns, last, recent] = await Promise.all([
    prisma.adCampaign.findMany(),
    prisma.adSpendDay.groupBy({ by: ["campaignId"], _max: { day: true } }),
    prisma.adSpendDay.groupBy({ by: ["campaignId"], where: { day: { gte: since } }, _sum: { spendGel: true } }),
  ]);
  const lastDay = new Map(last.map((l) => [l.campaignId, l._max.day]));
  const spend = new Map(recent.map((r) => [r.campaignId, r._sum.spendGel ?? 0]));
  return campaigns
    .map((c) => ({
      id: c.id, name: c.name, productId: c.productId, productTitle: c.productTitle,
      lastDay: lastDay.get(c.id) ?? null, spend30: round2(spend.get(c.id) ?? 0),
    }))
    .sort((a, b) => (b.lastDay ?? "").localeCompare(a.lastDay ?? "") || b.spend30 - a.spend30);
}

export async function setCampaignProduct(id: string, product: { id: string; title: string } | null) {
  await prisma.adCampaign.update({
    where: { id },
    data: { productId: product?.id ?? null, productTitle: product?.title ?? null },
  });
}

export type PeriodAdSpend = {
  total: number;
  byProduct: (ProductAdSpend & { title: string | null })[];
};

/** Spend of the inclusive day range, split by advertised product. */
export async function adSpendForDays(since: string, until: string): Promise<PeriodAdSpend> {
  const [rows, campaigns] = await Promise.all([
    prisma.adSpendDay.groupBy({ by: ["campaignId"], where: { day: { gte: since, lte: until } }, _sum: { spendGel: true } }),
    prisma.adCampaign.findMany(),
  ]);
  const product = new Map(campaigns.map((c) => [c.id, c.productId]));
  const names = new Map(campaigns.map((c) => [c.id, c.name]));
  const titles = new Map(campaigns.filter((c) => c.productId).map((c) => [c.productId!, c.productTitle]));
  const split = spendByProduct(rows.map((r) => ({ campaignId: r.campaignId, spendGel: r._sum.spendGel ?? 0 })), product, names);
  return {
    total: round2(split.reduce((s, p) => s + p.spendGel, 0)),
    byProduct: split.map((p) => ({ ...p, title: p.productId ? titles.get(p.productId) ?? null : null })),
  };
}
