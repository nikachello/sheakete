"use server";

import { getSettings } from "@/services/settings/settings.service";
import { dayRangeInZone } from "@/lib/time";

import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { OrderStatus, OrderType, Prisma } from "@prisma-client";
import { requireAdmin } from "@/lib/admin-auth";
import { confirmLead as confirmLeadTransition } from "@/services/analytics/confirm-lead.service";
import { changeStage, type StageChange } from "@/services/orders/order-engine";
import { courierFields } from "@/validations/order.validation";
import { scheduleConversions } from "@/lib/meta/outbox";
import { z } from "zod";

const leadId = z.string().uuid();
const optionalNote = z.string().trim().max(2000).optional();

// Every lead submitted through the site carries a submissionId and keeps it
// after confirmation (when its type flips to ORDER). Counting by that keeps
// confirmed leads in the "incoming leads" numbers.
const incomingLead: Prisma.OrderWhereInput = {
  OR: [{ type: OrderType.LEAD }, { submissionId: { not: null } }],
};

function revalidateLeads() {
  revalidatePath("/admin/leads");
  revalidatePath("/admin/orders");
  revalidatePath("/admin/today");
  revalidatePath("/admin/calls");
  revalidatePath("/admin/stocks");
}

export const getLeadsStats = async () => {
  await requireAdmin();
  // Calendar days in the shop's time zone (the server runs in UTC).
  const { timeZone } = await getSettings();
  const now = new Date();
  const today = dayRangeInZone(now, timeZone).start;
  const yesterday = dayRangeInZone(now, timeZone, -1).start;
  const weekAgo = dayRangeInZone(now, timeZone, -7).start;

  const [
    activeLeads,
    needsFollowUp,
    todayLeads,
    yesterdayLeads,
    weeklyConfirmed,
    weeklyTotal,
  ] = await prisma.$transaction([
    prisma.order.count({
      where: { type: OrderType.LEAD, status: OrderStatus.PENDING },
    }),
    prisma.order.count({
      where: {
        type: OrderType.LEAD,
        status: { in: [OrderStatus.NO_ANSWER, OrderStatus.CALLBACK] },
      },
    }),
    prisma.order.count({
      where: { ...incomingLead, createdAt: { gte: today } },
    }),
    prisma.order.count({
      where: { ...incomingLead, createdAt: { gte: yesterday, lt: today } },
    }),
    // Cohort conversion: of the leads that came in during the last 7 days,
    // how many became orders (whatever status they have reached since).
    prisma.order.count({
      where: {
        submissionId: { not: null },
        type: OrderType.ORDER,
        createdAt: { gte: weekAgo },
      },
    }),
    prisma.order.count({
      where: { ...incomingLead, createdAt: { gte: weekAgo } },
    }),
  ]);

  const conversionRate =
    weeklyTotal > 0 ? (weeklyConfirmed / weeklyTotal) * 100 : 0;

  const todayTrend =
    yesterdayLeads > 0
      ? ((todayLeads - yesterdayLeads) / yesterdayLeads) * 100
      : todayLeads > 0
        ? 100
        : 0;

  return {
    activeLeads: { count: activeLeads, label: "აქტიური ლიდები" },
    conversionRate: {
      percentage: Number(conversionRate.toFixed(2)),
      confirmed: weeklyConfirmed,
      total: weeklyTotal,
      label: "დადასტურება, ბოლო 7 დღე",
    },
    needsFollowUp: {
      count: needsFollowUp,
      label: "საჭიროებს შემდგომ კონტაქტს",
    },
    todayLeads: {
      count: todayLeads,
      trend: Number(todayTrend.toFixed(2)),
      yesterdayCount: yesterdayLeads,
      label: "დღეს შემოსული ლიდები",
    },
  };
};

/**
 * Quick action: Confirm a lead (convert to order)
 */
export async function confirmLead(id: string) {
  try {
    await requireAdmin();
    leadId.parse(id);
    const updatedOrder = await prisma.$transaction(async (tx) => {
      await confirmLeadTransition(tx, id);
      return tx.order.findUniqueOrThrow({ where: { id } });
    });
    scheduleConversions(id);
    revalidateLeads();

    return { success: true, order: updatedOrder };
  } catch (error) {
    console.error("Error confirming lead:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to confirm lead",
    };
  }
}

async function moveLead(id: string, change: StageChange) {
  return prisma.$transaction(async (tx) => {
    const lead = await tx.order.findUnique({ where: { id }, select: { type: true } });
    if (!lead || lead.type !== OrderType.LEAD) {
      throw new Error("ლიდი ვერ მოიძებნა (შესაძლოა უკვე შეკვეთაა)");
    }
    return changeStage(tx, id, change);
  });
}

/**
 * Quick action: Cancel a lead
 */
export async function cancelLead(id: string, reason?: string) {
  try {
    await requireAdmin();
    leadId.parse(id);
    const updatedOrder = await moveLead(id, {
      to: OrderStatus.CANCELLED,
      reason: optionalNote.parse(reason),
    });
    revalidateLeads();
    return { success: true, order: updatedOrder };
  } catch (error) {
    console.error("Error cancelling lead:", error);
    return { success: false, error: error instanceof Error ? error.message : "Failed to cancel lead" };
  }
}

/**
 * Quick action: Mark as "No Answer"
 */
export async function markAsNoAnswer(id: string, note?: string) {
  try {
    await requireAdmin();
    leadId.parse(id);
    const updatedOrder = await moveLead(id, {
      to: OrderStatus.NO_ANSWER,
      note: optionalNote.parse(note),
    });
    revalidateLeads();
    return { success: true, order: updatedOrder };
  } catch (error) {
    console.error("Error marking as no answer:", error);
    return { success: false, error: error instanceof Error ? error.message : "Failed to update lead" };
  }
}

/**
 * Quick action: customer asked to be called back at a specific time.
 */
export async function scheduleCallback(id: string, followUpAt: Date | string, note?: string) {
  try {
    await requireAdmin();
    leadId.parse(id);
    const when = z.coerce.date().parse(followUpAt);
    const updatedOrder = await moveLead(id, {
      to: OrderStatus.CALLBACK,
      followUpAt: when,
      note: optionalNote.parse(note),
    });
    revalidateLeads();
    return { success: true, order: updatedOrder };
  } catch (error) {
    console.error("Error scheduling callback:", error);
    return {
      success: false,
      error: error instanceof z.ZodError
        ? "მიუთითეთ გადარეკვის თარიღი და დრო"
        : error instanceof Error ? error.message : "Failed to schedule callback",
    };
  }
}

export const getLeads = async () => {
  await requireAdmin();
  return await prisma.order.findMany({
    where: {
      type: "LEAD",
      status: {
        notIn: ["SHIPPED", "DELIVERED", "RETURNED"],
      },
    },
    orderBy: { createdAt: "desc" },
  });
};

export async function confirmLeadAndCreateOrder(
  id: string,
  data: {
    city?: string;
    address?: string;
    courierLocationId?: string;
    parcelWeightKg?: number;
    expressDelivery?: boolean;
    productTitle?: string;
    productId?: string;
    expectedPrice?: number;
    quantity: number;
    productCost?: number;
    shippingFee?: number;
    additionalCosts?: number;
    comboDetails?: string;
    notes?: string;
  }
): Promise<{ success: true } | { success: false; error: string }> {
  try {
    await confirmLeadAndCreateOrderUnsafe(id, data);
    return { success: true };
  } catch (error) {
    console.error("Error converting lead:", error);
    if (error instanceof z.ZodError) {
      return { success: false, error: "არასწორი მონაცემები" };
    }
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to convert lead",
    };
  }
}

async function confirmLeadAndCreateOrderUnsafe(
  id: string,
  data: Parameters<typeof confirmLeadAndCreateOrder>[1]
) {
  await requireAdmin();
  leadId.parse(id);
  const input = z.object({
    city: z.string().trim().max(100).optional(),
    address: z.string().trim().max(500).optional(),
    ...courierFields,
    productTitle: z.string().max(300).optional(),
    productId: z.string().max(128).optional(),
    expectedPrice: z.number().positive().finite().optional(),
    quantity: z.number().int().positive().max(1000),
    productCost: z.number().nonnegative().finite().optional(),
    shippingFee: z.number().nonnegative().finite().optional(),
    additionalCosts: z.number().nonnegative().finite().optional(),
    comboDetails: z.string().max(1000).optional(),
    notes: z.string().max(2000).optional(),
  }).parse(data);
  const confirmed = await prisma.$transaction((tx) => confirmLeadTransition(tx, id, {
      ...input,
      productCost: input.productCost ?? 0,
      shippingFee: input.shippingFee ?? 0,
      additionalCosts: input.additionalCosts ?? 0,
  }));
  if (!confirmed) throw new Error("ლიდი უკვე დადასტურებულია ან ვერ მოიძებნა");
  scheduleConversions(id);
  revalidateLeads();
}
