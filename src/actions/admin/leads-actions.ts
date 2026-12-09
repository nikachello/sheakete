"use server";

import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { OrderStatus, OrderType, Prisma } from "@prisma-client";
import { requireAdmin } from "@/lib/admin-auth";
import { confirmLead as confirmLeadTransition } from "@/services/analytics/confirm-lead.service";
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
      where: { type: OrderType.LEAD, status: OrderStatus.NO_ANSWER },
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

async function setLeadStatus(
  id: string,
  status: OrderStatus,
  noteLine: string | undefined
) {
  return prisma.$transaction(async (tx) => {
    const lead = await tx.order.findUnique({ where: { id } });
    if (!lead || lead.type !== OrderType.LEAD) {
      throw new Error("ლიდი ვერ მოიძებნა (შესაძლოა უკვე შეკვეთაა)");
    }
    const changed = await tx.order.updateMany({
      // Only while it is still a lead: a concurrent confirmation wins.
      where: { id, type: OrderType.LEAD },
      data: {
        status,
        notes: noteLine ? `${noteLine}\n\n${lead.notes || ""}` : lead.notes,
      },
    });
    if (!changed.count) throw new Error("ლიდი უკვე შეიცვალა");
    return tx.order.findUniqueOrThrow({ where: { id } });
  });
}

/**
 * Quick action: Cancel a lead
 */
export async function cancelLead(id: string, reason?: string) {
  try {
    await requireAdmin();
    leadId.parse(id);
    const note = optionalNote.parse(reason);
    const updatedOrder = await setLeadStatus(
      id,
      OrderStatus.CANCELLED,
      note ? `გაუქმების მიზეზი: ${note}` : undefined
    );
    revalidateLeads();
    return { success: true, order: updatedOrder };
  } catch (error) {
    console.error("Error cancelling lead:", error);
    return { success: false, error: "Failed to cancel lead" };
  }
}

/**
 * Quick action: Mark as "No Answer"
 */
export async function markAsNoAnswer(id: string, note?: string) {
  try {
    await requireAdmin();
    leadId.parse(id);
    const updatedOrder = await setLeadStatus(
      id,
      OrderStatus.NO_ANSWER,
      optionalNote.parse(note)
    );
    revalidateLeads();
    return { success: true, order: updatedOrder };
  } catch (error) {
    console.error("Error marking as no answer:", error);
    return { success: false, error: "Failed to update lead" };
  }
}

/**
 * Bulk action: Confirm multiple leads
 */
export async function confirmMultipleLeads(leadIds: string[]) {
  try {
    await requireAdmin();
    const ids = z.array(leadId).max(100).parse(leadIds);
    const count = await prisma.$transaction(async (tx) => {
      let confirmed = 0;
      for (const id of ids) {
        if (await confirmLeadTransition(tx, id)) confirmed++;
      }
      return confirmed;
    });
    scheduleConversions();
    revalidateLeads();

    return { success: true, count };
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
    status: z.enum([
      OrderStatus.PENDING,
      OrderStatus.NO_ANSWER,
      OrderStatus.CANCELLED,
      OrderStatus.CONFIRMED,
    ]),
    expectedPrice: z.coerce.number().positive().finite(),
  })
  .partial()
  .strict();

export async function updateLead(
  id: string,
  data: Partial<{
    customerName: string;
    customerPhone: string;
    status: OrderStatus;
    expectedPrice: number;
  }>
) {
  await requireAdmin();
  leadId.parse(id);
  const { status, ...fields } = updateLeadSchema.parse(data);
  if (fields.customerPhone) {
    // Same normalisation as the public form; Meta hashing relies on it.
    fields.customerPhone = normalizePhone(fields.customerPhone);
  }

  if (status === OrderStatus.CONFIRMED) {
    const confirmed = await prisma.$transaction((tx) =>
      confirmLeadTransition(tx, id, fields)
    );
    if (!confirmed) throw new Error("ლიდი ვერ მოიძებნა");
    scheduleConversions(id);
  } else {
    const changed = await prisma.order.updateMany({
      where: { id, type: OrderType.LEAD },
      data: { ...fields, ...(status ? { status } : {}) },
    });
    if (!changed.count) throw new Error("ლიდი ვერ მოიძებნა");
  }

  revalidateLeads();
}

export async function confirmLeadAndCreateOrder(
  id: string,
  data: {
    city?: string;
    address?: string;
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
