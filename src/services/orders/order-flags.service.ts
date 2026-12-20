import { OrderStatus } from "@prisma-client";
import { leadMarks, orderFlags, type LeadMark, type OrderFlag } from "@/lib/order-flags";
import { getSettings } from "@/services/settings/settings.service";
import { enteredAt, noAnswerTries } from "@/services/today/today.service";

type Row = { id: string; status: OrderStatus; updatedAt: Date; deliveredAt: Date | null; remittanceId: string | null };

/** Attention flags for each order that has any, keyed by order id. */
export async function flagsForOrders(orders: readonly Row[], now = new Date()): Promise<Record<string, OrderFlag[]>> {
  const settings = await getSettings();
  const ids = (s: OrderStatus) => orders.filter((o) => o.status === s).map((o) => o.id);
  const [confirmedAt, shippedAt] = await Promise.all([
    enteredAt(ids(OrderStatus.CONFIRMED), OrderStatus.CONFIRMED),
    enteredAt(ids(OrderStatus.SHIPPED), OrderStatus.SHIPPED),
  ]);
  const out: Record<string, OrderFlag[]> = {};
  for (const o of orders) {
    const flags = orderFlags(o, { confirmedAt: confirmedAt.get(o.id), shippedAt: shippedAt.get(o.id) }, settings, now);
    if (flags.length) out[o.id] = flags;
  }
  return out;
}

/** Marks for each lead that has any (waiting for a first call, or missed calls), keyed by lead id. */
export async function marksForLeads(
  leads: readonly { id: string; status: OrderStatus; createdAt: Date }[],
  now = new Date(),
): Promise<Record<string, LeadMark[]>> {
  const settings = await getSettings();
  const open = leads.filter((l) => l.status === "PENDING" || l.status === "NO_ANSWER" || l.status === "CALLBACK");
  const tries = await noAnswerTries(open.map((l) => l.id));
  const out: Record<string, LeadMark[]> = {};
  for (const l of open) {
    const marks = leadMarks(l, tries.get(l.id) ?? 0, settings, now);
    if (marks.length) out[l.id] = marks;
  }
  return out;
}
