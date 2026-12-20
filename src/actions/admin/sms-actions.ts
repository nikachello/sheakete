"use server";

import z from "zod";
import { revalidatePath } from "next/cache";
import { requireAccess } from "@/lib/admin-auth";
import { sendBulkSms, sendDelayedSms } from "@/services/sms/sms.service";
import { MAX_RECIPIENTS, findSmsAudience, smsAudienceSchema } from "@/services/sms/sms-audience.service";
import { audit } from "@/services/staff/audit.service";
import { SMS_MAX_LENGTH } from "@/lib/sms";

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

/** Everyone the chosen filter reaches, so the list can be checked and people unticked by hand. */
export async function previewSmsAudience(rawAudience: unknown): Promise<
  { success: true; count: number; people: { phone: string; name: string | null }[]; invalid: string[] } | { success: false; error: string }
> {
  try {
    await requireAccess("sms");
    const { recipients, invalid } = await findSmsAudience(smsAudienceSchema.parse(rawAudience));
    const people = recipients.slice(0, MAX_RECIPIENTS).map((r) => ({ phone: r.phone, name: r.name }));
    return { success: true, count: recipients.length, people, invalid };
  } catch (error) {
    console.error("Failed to preview SMS audience:", error);
    return { success: false, error: error instanceof z.ZodError ? "აირჩიეთ ვის გაეგზავნოს" : "სია ვერ ჩაიტვირთა" };
  }
}

/**
 * A custom SMS from the SMS page. The list is worked out again here, never taken from the
 * browser: the browser can only leave people out (the numbers unticked by hand).
 */
export async function sendCustomSmsAction(rawAudience: unknown, rawText: unknown, rawExclude: unknown = []): Promise<SmsActionResult> {
  try {
    const viewer = await requireAccess("sms");
    const audience = smsAudienceSchema.parse(rawAudience);
    const text = z.string().trim().min(1).max(SMS_MAX_LENGTH).parse(rawText);
    const exclude = new Set(z.array(z.string().max(20)).max(MAX_RECIPIENTS * 5).parse(rawExclude));
    if (!process.env.SMSOFFICE_API_KEY) return { success: false, error: "SMS ჯერ ჩართული არ არის (Vercel-ში SMSOFFICE_API_KEY აკლია)." };
    const recipients = (await findSmsAudience(audience)).recipients.filter((r) => !exclude.has(r.phone));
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
