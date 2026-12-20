import { randomUUID } from "node:crypto";
import type { SmsKind } from "@prisma-client";
import { prisma } from "@/lib/prisma";
import { sendSms, shippedSms, smsPhone, type SmsResult } from "@/lib/sms";

export interface CustomerSms {
  orderId?: string | null;
  phone: string;
  kind: SmsKind;
  text: string;
  /** "website" | "system" | the person's name */
  actor: string;
}

/**
 * Sends one SMS to a customer and writes it to the SMS log. Never throws:
 * a failed SMS must not stop the order it belongs to.
 * While SMS is switched off (no API key) nothing is sent and nothing is logged.
 */
export async function sendCustomerSms(sms: CustomerSms): Promise<SmsResult> {
  // 20 characters, the most smsoffice keeps; its delivery report comes back with it.
  const reference = randomUUID().replace(/-/g, "").slice(0, 20);
  const result = await sendSms(sms.phone, sms.text, reference);
  if (result.status === "OFF") return result;
  try {
    await prisma.smsMessage.create({
      data: {
        orderId: sms.orderId ?? null,
        phone: smsPhone(sms.phone) ?? sms.phone,
        kind: sms.kind,
        text: sms.text,
        status: result.status,
        error: result.status === "FAILED" ? result.error : null,
        reference: result.status === "SENT" ? reference : null,
        actor: sms.actor,
      },
    });
  } catch (error) {
    console.error("SMS sent; failed to write the SMS log:", error);
  }
  return result;
}

/**
 * The "shipped" SMS for each order that is still shipped and has not had one yet
 * (shipped, undone and shipped again still gets one text). Never throws.
 * Sends a few at a time, so marking a whole day's parcels stays quick.
 */
export async function sendShippedSms(orderIds: string[], actor: string): Promise<void> {
  if (!process.env.SMSOFFICE_API_KEY || !orderIds.length) return;
  try {
    const alreadyTexted = await prisma.smsMessage.findMany({
      where: { orderId: { in: orderIds }, kind: "SHIPPED", status: { in: ["SENT", "DELIVERED"] } },
      select: { orderId: true },
    });
    const skip = alreadyTexted.map((m) => m.orderId).filter((id): id is string => id != null);
    const orders = await prisma.order.findMany({
      where: { id: { in: orderIds.filter((id) => !skip.includes(id)) }, status: "SHIPPED" },
      select: { id: true, customerPhone: true, productTitle: true, comboDetails: true, expectedPrice: true },
    });
    for (let i = 0; i < orders.length; i += 5) {
      await Promise.all(orders.slice(i, i + 5).map((order) => sendCustomerSms({
        orderId: order.id, phone: order.customerPhone, kind: "SHIPPED", text: shippedSms(order), actor,
      })));
    }
  } catch (error) {
    console.error("Orders shipped; shipped SMS unavailable:", error);
  }
}
