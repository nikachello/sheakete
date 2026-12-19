"use server";

import { prisma } from "@/lib/prisma";
import { requireAccess, requireAdmin } from "@/lib/admin-auth";
import { audit } from "@/services/staff/audit.service";
import { stockManager } from "@/services/inventory/stock-manager.service";
import { revalidatePath } from "next/cache";
import { StockMovementType } from "@prisma-client";
import { z } from "zod";

const addStockSchema = z.object({
  productId: z.string().min(1).max(128),
  productTitle: z.string().min(1).max(300),
  quantity: z.number().int().finite(),
  type: z.literal("ADJUSTMENT"),
  notes: z.string().max(2000).optional(),
});

export async function getStockLevels() {
  try {
    await requireAdmin();
    const stocks = await prisma.stock.findMany({
      orderBy: { updatedAt: "desc" },
    });

    return { success: true, data: stocks };
  } catch (error) {
    console.error("Failed to get stock levels:", error);
    return { success: false, error: "Failed to fetch stock" };
  }
}

export async function getLowStockAlerts() {
  try {
    await requireAdmin();
    const alerts = await stockManager.getLowStockAlerts();
    return { success: true, data: alerts };
  } catch (error) {
    console.error("Failed to get low stock alerts:", error);
    return { success: false, error: "Failed to fetch alerts" };
  }
}

/**
 * Manual correction of a product's count (recount, found / missing units).
 * Purchases go through the purchases page so payment and landed cost are recorded.
 */
export async function addStockAction(rawData: {
  productId: string;
  productTitle: string;
  quantity: number;
  type: "ADJUSTMENT";
  notes?: string;
}) {
  try {
    const viewer = await requireAccess("stocks");
    const parsed = addStockSchema.safeParse(rawData);
    if (!parsed.success) {
      return { success: false, error: "არასწორი მონაცემები" };
    }
    const data = parsed.data;
    if (data.quantity === 0) {
      return { success: false, error: "რაოდენობა არ შეიძლება იყოს 0" };
    }

    await stockManager.addStock({
      productId: data.productId,
      productTitle: data.productTitle,
      quantity: data.quantity,
      type: StockMovementType.ADJUSTMENT,
      notes: data.notes,
    });

    await audit(viewer, `მარაგის კორექცია: ${data.productTitle}, ${data.quantity > 0 ? "+" : ""}${data.quantity}`);
    revalidatePath("/admin/stocks");
    return { success: true };
  } catch (error) {
    console.error("Failed to adjust stock:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "კორექცია ვერ მოხერხდა",
    };
  }
}

/**
 * Reset every product's reserved count to what its confirmed orders hold.
 * Run by hand from the stock page when the count looks wrong.
 */
export async function recountReservationsAction() {
  try {
    const viewer = await requireAccess("stocks");
    const changed = await stockManager.recountReservations();
    await audit(viewer, "გადათვალა რეზერვი");
    revalidatePath("/admin/stocks");
    revalidatePath("/admin/today");
    return { success: true as const, data: changed };
  } catch (error) {
    console.error("Failed to recount reservations:", error);
    return { success: false as const, error: "რეზერვის გადათვლა ვერ მოხერხდა" };
  }
}
