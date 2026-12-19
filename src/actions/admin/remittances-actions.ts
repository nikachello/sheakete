"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAccess, type Viewer } from "@/lib/admin-auth";
import type { Section } from "@/lib/staff";
import { audit } from "@/services/staff/audit.service";
import {
  createSettlement,
  deleteSettlement,
  saveCourier,
  SettlementError,
  updateSettlement,
} from "@/services/couriers/settlement.service";

type Result = { success: true } | { success: false; error: string };

const text = (max: number) => z.string().trim().max(max).optional().transform((v) => (v ? v : null));

const settlementSchema = z.object({
  courierId: z.string().uuid(),
  direction: z.enum(["FROM_COURIER", "TO_COURIER"]),
  amount: z.number().finite().positive("თანხა უნდა იყოს 0-ზე მეტი").max(10_000_000),
  date: z.coerce.date(),
  feesDeducted: z.boolean().default(true),
  bankReference: text(100),
  notes: text(500),
  orderIds: z.array(z.string().uuid()).max(5000).default([]),
});

const settlementUpdateSchema = settlementSchema
  .pick({ amount: true, date: true, feesDeducted: true, bankReference: true, notes: true, orderIds: true })
  .extend({ id: z.string().uuid() });

const courierSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1, "სახელი აუცილებელია").max(100),
  active: z.boolean(),
  deductsFees: z.boolean(),
  isDefault: z.boolean(),
});

function revalidateMoney() {
  revalidatePath("/admin/remittances");
  revalidatePath("/admin/orders");
  revalidatePath("/admin/today");
  revalidatePath("/admin/finances");
  revalidatePath("/admin/settings");
}

/** `what` is the audit line, written only when the action went through. */
async function run(section: Section, what: string, action: (viewer: Viewer) => Promise<unknown>, fallback: string): Promise<Result> {
  try {
    const viewer = await requireAccess(section);
    await action(viewer);
    await audit(viewer, what);
    revalidateMoney();
    return { success: true };
  } catch (error) {
    console.error(fallback, error);
    if (error instanceof z.ZodError) return { success: false, error: error.issues[0]?.message || "არასწორი მონაცემები" };
    if (error instanceof SettlementError) return { success: false, error: error.message };
    return { success: false, error: fallback };
  }
}

/** Money that moved with a courier: their transfer to us, or our payment to them. */
export async function recordSettlement(raw: unknown) {
  return run("remittances", "ჩაწერა კურიერთან ანგარიშსწორება", (v) => createSettlement(settlementSchema.parse(raw), v.name), "ჩანაწერი ვერ შეინახა");
}

/** Corrects a recorded transfer or payment, including which orders a transfer covers. */
export async function editSettlement(raw: unknown) {
  return run("remittances", "შეცვალა კურიერთან ანგარიშსწორება", (v) => updateSettlement(settlementUpdateSchema.parse(raw), v.name), "ჩანაწერი ვერ შეინახა");
}

export async function removeSettlement(id: string) {
  return run("remittances", "წაშალა კურიერთან ანგარიშსწორება", (v) => deleteSettlement(z.string().uuid().parse(id), v.name), "ჩანაწერი ვერ წაიშალა");
}

export async function saveCourierAction(raw: unknown) {
  return run("settings", "შეცვალა კურიერი", () => saveCourier(courierSchema.parse(raw)), "კურიერი ვერ შეინახა");
}
