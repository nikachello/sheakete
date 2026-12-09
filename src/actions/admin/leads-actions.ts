"use server";

import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { OrderStatus, OrderType, Prisma } from "@prisma-client";
import { requireAdmin } from "@/lib/admin-auth";
import { confirmLead as confirmLeadTransition } from "@/services/analytics/confirm-lead.service";
import { changeStage, type StageChange } from "@/services/orders/order-engine";
import { recordOrderEvent } from "@/services/orders/order-history";
import { diffFields } from "@/lib/orders/history";
import { courierFields } from "@/validations/order.validation";
import { scheduleConversions } from "@/lib/meta/outbox";
import { normalizePhone } from "@/lib/meta/payload";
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
  revalidatePath("/admin/dashboard");
  revalidatePath("/admin/today");
  revalidatePath("/admin/stocks");
}

export const getLeadsStats = async () => {
  await requireAdmin();
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  const weekAgo = new Date(today);
  weekAgo.setDate(weekAgo.getDate() - 7);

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
      label: "კონვერსიის მაჩვენებელი",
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

export async function getLeadsAnalytics() {
  await requireAdmin();
  const now = new Date();
  const thirtyDaysAgo = new Date(now);
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

  const [statusBreakdown, dailyLeads] = await Promise.all([
    prisma.order.groupBy({
      by: ["status"],
      where: {
        type: OrderType.LEAD,
        createdAt: { gte: thirtyDaysAgo },
      },
      _count: {
        id: true,
      },
    }),

    prisma.$queryRaw`
      SELECT
        DATE("createdAt") as date,
        COUNT(*) as count
      FROM "Order"
      WHERE ("type" = 'LEAD' OR "submissionId" IS NOT NULL)
        AND "createdAt" >= ${thirtyDaysAgo}
      GROUP BY DATE("createdAt")
      ORDER BY date DESC
    `,
  ]);

  return {
    statusBreakdown,
    dailyLeads,
  };
}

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

/**
 * Bulk action: Confirm multiple leads. Each lead is its own transaction, so one
 * lead without stock doesn't block the others.
 */
export async function confirmMultipleLeads(leadIds: string[]) {
  try {
    await requireAdmin();
    const ids = z.array(leadId).max(100).parse(leadIds);
    let count = 0;
    const failures: string[] = [];
    for (const id of ids) {
      try {
        if (await prisma.$transaction((tx) => confirmLeadTransition(tx, id))) count++;
      } catch (error) {
        failures.push(error instanceof Error ? error.message : id);
      }
    }
    scheduleConversions();
    revalidateLeads();

    return failures.length
      ? { success: count > 0, count, error: failures.join("\n") }
      : { success: true, count };
  } catch (error) {
    console.error("Error confirming multiple leads:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to confirm leads",
    };
  }
}

/**
 * Get lead by ID
 */
export async function getLeadById(id: string) {
  try {
    await requireAdmin();
    leadId.parse(id);
    const lead = await prisma.order.findUnique({
      where: { id },
    });

    return { success: true, lead };
  } catch (error) {
    console.error("Error fetching lead:", error);
    return { success: false, error: "Failed to fetch lead" };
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

const updateLeadSchema = z
  .object({
    customerName: z.string().trim().min(2).max(100),
    customerPhone: z.string().trim().min(9).max(30),
    expectedPrice: z.coerce.number().positive().finite(),
  })
  .partial()
  .strict();

/** Edits a lead's details. Stage changes go through the stage actions/engine. */
export async function updateLead(
  id: string,
  data: Partial<{
    customerName: string;
    customerPhone: string;
    expectedPrice: number;
  }>
) {
  await requireAdmin();
  leadId.parse(id);
  const fields = updateLeadSchema.parse(data);
  if (fields.customerPhone) {
    // Same normalisation as the public form; Meta hashing relies on it.
    fields.customerPhone = normalizePhone(fields.customerPhone);
  }

  await prisma.$transaction(async (tx) => {
    const before = await tx.order.findFirst({ where: { id, type: OrderType.LEAD } });
    if (!before) throw new Error("ლიდი ვერ მოიძებნა");
    // Compare-and-set on updatedAt so the logged "before" values are the real ones.
    const changed = await tx.order.updateMany({
      where: { id, type: OrderType.LEAD, updatedAt: before.updatedAt },
      data: fields,
    });
    if (!changed.count) throw new Error("ლიდი შეიცვალა სხვა მოქმედებით. განაახლეთ გვერდი.");

    const changes = diffFields(before, fields);
    if (Object.keys(changes).length) {
      await recordOrderEvent(tx, { orderId: id, kind: "EDITED", actor: "admin", data: { changes } });
    }
  });

  revalidateLeads();
}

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
