"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAccess } from "@/lib/admin-auth";
import { monthDays } from "@/lib/ad-spend";
import { getProducts } from "@/actions/admin/products-actions";
import { AdSyncError, setCampaignProduct, syncAdSpend, type SyncResult } from "@/services/ads/meta-ads.service";

type Result<T = undefined> = { success: true; data?: T } | { success: false; error: string };

function revalidateMoney() {
  revalidatePath("/admin/settings");
  revalidatePath("/admin/finances");
  revalidatePath("/admin/expenses");
}

const monthInput = z.object({ year: z.number().int().min(2020).max(2100), month: z.number().int().min(1).max(12) });

/** Sync the last days now, or (with a month) re-read that whole month. */
export async function syncAdSpendNow(rawMonth?: unknown): Promise<Result<SyncResult>> {
  try {
    await requireAccess("settings");
    const range = rawMonth === undefined ? undefined : (() => {
      const { year, month } = monthInput.parse(rawMonth);
      return monthDays(year, month);
    })();
    const data = await syncAdSpend(range);
    revalidateMoney();
    return { success: true, data };
  } catch (e) {
    if (e instanceof AdSyncError) return { success: false, error: e.message };
    console.error("Ad spend sync failed:", e);
    return { success: false, error: e instanceof z.ZodError ? "არასწორი თვე" : "სინქრონიზაცია ვერ მოხერხდა" };
  }
}

/** Link a campaign to the product it advertises (null = unlink). */
export async function linkCampaignProduct(campaignId: unknown, productId: unknown): Promise<Result> {
  try {
    await requireAccess("settings");
    const id = z.string().min(1).max(64).parse(campaignId);
    const pid = z.string().min(1).max(128).nullable().parse(productId);
    let product: { id: string; title: string } | null = null;
    if (pid) {
      const found = ((await getProducts()) as { _id: string; title: string }[]).find((p) => p._id === pid);
      if (!found) return { success: false, error: "პროდუქტი ვერ მოიძებნა" };
      product = { id: found._id, title: found.title };
    }
    await setCampaignProduct(id, product);
    revalidateMoney();
    return { success: true };
  } catch (e) {
    console.error("Linking campaign failed:", e);
    return { success: false, error: "ვერ შეინახა" };
  }
}
