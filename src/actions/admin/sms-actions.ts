"use server";

import z from "zod";
import { revalidatePath } from "next/cache";
import { requireAccess } from "@/lib/admin-auth";
import { sendBulkSms, sendDelayedSms } from "@/services/sms/sms.service";
import { MAX_RECIPIENTS, findSmsAudience, smsAudienceSchema } from "@/services/sms/sms-audience.service";
import { audit } from "@/services/staff/audit.service";
import { SMS_MAX_LENGTH } from "@/lib/sms";
import { formatPhone } from "@/lib/phone";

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

const PREVIEW_NAMES = 8;

/** How many people the chosen filter reaches, with a few names to check it's the right group. */
export async function previewSmsAudience(rawAudience: unknown): Promise<
  { success: true; count: number; names: string[]; invalid: string[] } | { success: false; error: string }
> {
  try {
    await requireAccess("sms");
    const { recipients, invalid } = await findSmsAudience(smsAudienceSchema.parse(rawAudience));
    const names = recipients.slice(0, PREVIEW_NAMES).map((r) => r.name ?? formatPhone(r.phone.slice(3)));
    return { success: true, count: recipients.length, names, invalid };
  } catch (error) {
    console.error("Failed to preview SMS audience:", error);
    return { success: false, error: error instanceof z.ZodError ? "აირჩიეთ ვის გაეგზავნოს" : "სია ვერ ჩაიტვირთა" };
  }
}

/** A custom SMS from the SMS page. The list is worked out again here, never taken from the browser. */
export async function sendCustomSmsAction(rawAudience: unknown, rawText: unknown): Promise<SmsActionResult> {
  try {
    const viewer = await requireAccess("sms");
    const audience = smsAudienceSchema.parse(rawAudience);
    const text = z.string().trim().min(1).max(SMS_MAX_LENGTH).parse(rawText);
    if (!process.env.SMSOFFICE_API_KEY) return { success: false, error: "SMS ჯერ ჩართული არ არის (Vercel-ში SMSOFFICE_API_KEY აკლია)." };
    const { recipients } = await findSmsAudience(audience);
    if (recipients.length === 0) return { success: false, error: "ამ არჩევანით არავინ მოიძებნა" };
    if (recipients.length > MAX_RECIPIENTS) {
      return { success: false, error: `ერთ SMS-ს მაქსიმუმ ${MAX_RECIPIENTS} ადამიანს ვუგზავნით. შეავიწროვეთ არჩევანი.` };
    }
    const result = await sendBulkSms(recipients, text, viewer.name);
    await audit(viewer, `SMS ${recipients.length} ადამიანს (${result.sent} გაიგზავნა): ${text.slice(0, 80)}`);
    revalidatePath("/admin/sms");
    return { success: true, ...result };
  } catch (error) {
    console.error("Failed to send custom SMS:", error);
    return { success: false, error: error instanceof z.ZodError ? "შეამოწმეთ ტექსტი და მიმღებები" : "SMS ვერ გაიგზავნა" };
  }
}
