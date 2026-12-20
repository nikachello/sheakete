"use server";

import z from "zod";
import { revalidatePath } from "next/cache";
import { requireAccess } from "@/lib/admin-auth";
import { sendDelayedSms } from "@/services/sms/sms.service";

type SmsActionResult = { success: true; sent: number; failed: number; error?: string } | { success: false; error: string };

/** "Delayed" SMS to the chosen shipped orders, sent by hand from the order page or the orders table. */
export async function sendDelayedSmsAction(rawIds: unknown): Promise<SmsActionResult> {
  try {
    const viewer = await requireAccess("orders");
    const ids = z.array(z.string().uuid()).min(1).max(200).parse(rawIds);
    if (!process.env.SMSOFFICE_API_KEY) return { success: false, error: "SMS ჯერ ჩართული არ არის (Vercel-ში SMSOFFICE_API_KEY აკლია)." };
    const result = await sendDelayedSms(ids, viewer.name);
    revalidatePath("/admin/orders/[id]", "page");
    return { success: true, ...result };
  } catch (error) {
    console.error("Failed to send delayed SMS:", error);
    return { success: false, error: "SMS ვერ გაიგზავნა" };
  }
}
