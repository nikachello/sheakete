import { prisma } from "@/lib/prisma";
import { customerSummary, phoneKey } from "@/lib/customers";
import { failedDeliveryCost, orderGrossRevenue } from "@/lib/order-financials";

/** Every order and lead of one phone number, newest first, with what the number has done so far. */
export async function getCustomer(phone: string) {
  const key = phoneKey(phone);
  if (!key) return null;
  // Numbers are stored as typed ("555…" or "+995555…"), so match the tail and then compare exactly.
  const found = await prisma.order.findMany({
    where: { customerPhone: { endsWith: key.slice(-6) } },
    orderBy: { createdAt: "desc" },
  });
  const orders = found.filter((o) => phoneKey(o.customerPhone) === key);
  if (orders.length === 0) return null;
  const summary = customerSummary(orders.map((o) => ({
    status: o.status,
    createdAt: o.createdAt,
    paid: o.status === "DELIVERED" ? orderGrossRevenue(o) : 0,
    lost: o.status === "REFUSED" || o.status === "RETURNED" ? failedDeliveryCost(o) : 0,
  })));
  // The newest spelling of the name, and every address used.
  const places = [...new Set(orders.map((o) => [o.city, o.address].filter(Boolean).join(", ")).filter(Boolean))];
  return { key, phone: orders[0].customerPhone, name: orders[0].customerName, names: [...new Set(orders.map((o) => o.customerName))], places, orders, summary };
}

export type Customer = NonNullable<Awaited<ReturnType<typeof getCustomer>>>;

/** One order with its timeline and the customer it belongs to. */
export async function getOrderPage(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const order = await prisma.order.findUnique({
    where: { id },
    include: {
      courier: { select: { name: true } },
      events: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
    },
  });
  if (!order) return null;
  return { order, customer: await getCustomer(order.customerPhone) };
}
