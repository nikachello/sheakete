import z from "zod";
import { OrderStatus, type Prisma } from "@prisma-client";
import { prisma } from "@/lib/prisma";
import { findBlocked } from "@/lib/blocklist";
import { getBlocklist } from "@/services/customers/blocklist.service";
import { parsePhoneList, smsRecipients, type SmsRecipient } from "@/lib/sms";

/** Who a custom SMS goes to: customers picked by their orders, or numbers typed by hand. */
export const smsAudienceSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("orders"),
    statuses: z.array(z.nativeEnum(OrderStatus)).min(1),
    product: z.string().max(200).optional(), // product title; empty = all products
    days: z.number().int().min(1).max(3650).optional(), // orders from the last N days; empty = any time
  }),
  z.object({
    mode: z.literal("phones"),
    phones: z.string().max(20000),
  }),
]);
export type SmsAudience = z.infer<typeof smsAudienceSchema>;

/** The most people one custom SMS can go to, so a wrong filter can't empty the balance. */
export const MAX_RECIPIENTS = 2000;

/** The people an SMS would reach. Blacklisted numbers are always left out. */
export async function findSmsAudience(audience: SmsAudience, now = new Date()): Promise<{ recipients: SmsRecipient[]; invalid: string[] }> {
  const blocklist = await getBlocklist();
  const isBlocked = (phone: string) => findBlocked(blocklist, phone) != null;

  if (audience.mode === "phones") {
    const { valid, invalid } = parsePhoneList(audience.phones);
    const recipients = smsRecipients(valid.map((phone) => ({ id: null, customerName: null, customerPhone: phone })), isBlocked);
    return { recipients, invalid };
  }

  const where: Prisma.OrderWhereInput = { status: { in: audience.statuses } };
  if (audience.product) where.productTitle = audience.product;
  if (audience.days) where.createdAt = { gte: new Date(now.getTime() - audience.days * 86_400_000) };
  const orders = await prisma.order.findMany({
    where,
    orderBy: { createdAt: "desc" },
    select: { id: true, customerName: true, customerPhone: true },
  });
  return { recipients: smsRecipients(orders, isBlocked), invalid: [] };
}

/** Product titles that have orders, for the product filter. */
export async function orderedProducts(): Promise<string[]> {
  const rows = await prisma.order.findMany({
    where: { productTitle: { not: null } },
    distinct: ["productTitle"],
    select: { productTitle: true },
    orderBy: { productTitle: "asc" },
  });
  return rows.map((r) => r.productTitle!).filter(Boolean);
}

/** The newest SMS of every kind, for the log on the SMS page. Empty if the table is not created yet. */
export async function recentSms(take = 200) {
  try {
    return await prisma.smsMessage.findMany({ orderBy: { createdAt: "desc" }, take });
  } catch {
    return [];
  }
}
