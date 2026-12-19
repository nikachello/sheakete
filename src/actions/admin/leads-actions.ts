"use server";

import { getSettings } from "@/services/settings/settings.service";
import { dayRangeInZone } from "@/lib/time";

import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { OrderStatus, OrderType, Prisma } from "@prisma-client";
import { requireAccess, requireAdmin } from "@/lib/admin-auth";
import { confirmLead as confirmLeadTransition } from "@/services/analytics/confirm-lead.service";
import { changeStage, type StageChange } from "@/services/orders/order-engine";
import { courierFields } from "@/validations/order.validation";
import { scheduleConversions } from "@/lib/meta/outbox";
import { z } from "zod";
import { INCOMING_LEADS } from "@/lib/test-leads";
import type { LeadsStats } from "@/types/leads";

const leadId = z.string().uuid();
const optionalNote = z.string().trim().max(2000).optional();

// Every lead submitted through the site carries a submissionId and keeps it
// after confirmation (when its type flips to ORDER). Counting by that keeps
// confirmed leads in the "incoming leads" numbers.
// Test leads ("TEST …") are left out of the counts.
const incomingLead: Prisma.OrderWhereInput = INCOMING_LEADS;

function revalidateLeads() {
  revalidatePath("/admin/leads");
  revalidatePath("/admin/orders");
  revalidatePath("/admin/today");
  revalidatePath("/admin/calls");
  revalidatePath("/admin/stocks");
}

export const getLeadsStats = async (): Promise<LeadsStats> => {
  await requireAdmin();
  // Calendar days in the shop's time zone (the server runs in UTC).
  const { timeZone } = await getSettings();
  const now = new Date();
  const today = dayRangeInZone(now, timeZone).start;
  const yesterday = dayRangeInZone(now, timeZone, -1).start;
  const lead = { type: OrderType.LEAD };

  const [fresh, noAnswer, callbacksDue, callbacksLater, todayLeads, yesterdayLeads] = await prisma.$transaction([
    prisma.order.count({ where: { ...lead, status: OrderStatus.PENDING } }),
    prisma.order.count({ where: { ...lead, status: OrderStatus.NO_ANSWER } }),
    // A call-back with no time set is due now.
    prisma.order.count({
      where: { ...lead, status: OrderStatus.CALLBACK, OR: [{ followUpAt: null }, { followUpAt: { lte: now } }] },
    }),
    prisma.order.count({ where: { ...lead, status: OrderStatus.CALLBACK, followUpAt: { gt: now } } }),
    prisma.order.count({ where: { ...incomingLead, createdAt: { gte: today } } }),
    prisma.order.count({ where: { ...incomingLead, createdAt: { gte: yesterday, lt: today } } }),
  ]);

  return { fresh, noAnswer, callbacksDue, callbacksLater, today: todayLeads, yesterday: yesterdayLeads };
};

/**
 * Quick action: Confirm a lead (convert to order)
 */
export async function confirmLead(id: string) {
  try {
    const viewer = await requireAccess("leads");
    leadId.parse(id);
    const updatedOrder = await prisma.$transaction(async (tx) => {
      await confirmLeadTransition(tx, id, undefined, viewer.name);
      return tx.order.findUniqueOrThrow({ where: { id } });
    });
    scheduleConversions(id);
    revalidateLeads();

    return { success: true, order: updatedOrder };
  } catch (error) {
    console.error("Error confirming lead:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "ლიდი ვერ დადასტურდა",
    };
  }
}

async function moveLead(id: string, change: StageChange, actor: string) {
  return prisma.$transaction(async (tx) => {
    const lead = await tx.order.findUnique({ where: { id }, select: { type: true } });
    if (!lead || lead.type !== OrderType.LEAD) {
      throw new Error("ლიდი ვერ მოიძებნა (შესაძლოა უკვე შეკვეთაა)");
    }
    return changeStage(tx, id, change, new Date(), actor);
  });
}

/**
 * Quick action: Cancel a lead
 */
export async function cancelLead(id: string, reason?: string) {
  try {
    const viewer = await requireAccess("leads");
    leadId.parse(id);
    const updatedOrder = await moveLead(id, {
      to: OrderStatus.CANCELLED,
      reason: optionalNote.parse(reason),
    }, viewer.name);
    revalidateLeads();
    return { success: true, order: updatedOrder };
  } catch (error) {
    console.error("Error cancelling lead:", error);
    return { success: false, error: error instanceof Error ? error.message : "ლიდი ვერ გაუქმდა" };
  }
}

/**
 * Quick action: Mark as "No Answer"
 */
export async function markAsNoAnswer(id: string, note?: string) {
  try {
    const viewer = await requireAccess("leads");
    leadId.parse(id);
    const updatedOrder = await moveLead(id, {
      to: OrderStatus.NO_ANSWER,
      note: optionalNote.parse(note),
    }, viewer.name);
    revalidateLeads();
    return { success: true, order: updatedOrder };
  } catch (error) {
    console.error("Error marking as no answer:", error);
    return { success: false, error: error instanceof Error ? error.message : "ლიდი ვერ შეიცვალა" };
  }
}

/**
 * Quick action: customer asked to be called back at a specific time.
 */
export async function scheduleCallback(id: string, followUpAt: Date | string, note?: string) {
  try {
    const viewer = await requireAccess("leads");
    leadId.parse(id);
    const when = z.coerce.date().parse(followUpAt);
    const updatedOrder = await moveLead(id, {
      to: OrderStatus.CALLBACK,
      followUpAt: when,
      note: optionalNote.parse(note),
    }, viewer.name);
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
      error: error instanceof Error ? error.message : "ლიდი ვერ გადავიდა შეკვეთაში",
    };
  }
}

async function confirmLeadAndCreateOrderUnsafe(
  id: string,
  data: Parameters<typeof confirmLeadAndCreateOrder>[1]
) {
  const viewer = await requireAccess("leads");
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
  }, viewer.name));
  if (!confirmed) throw new Error("ლიდი უკვე დადასტურებულია ან ვერ მოიძებნა");
  scheduleConversions(id);
  revalidateLeads();
}
