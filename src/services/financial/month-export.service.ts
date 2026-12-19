import { OrderStatus } from "@prisma-client";
import { prisma } from "@/lib/prisma";
import { monthRangeInZone, yearMonthInZone } from "@/lib/time";
import { monthIndex, type YearMonth } from "@/lib/months";
import { failedDeliveryCost, orderGrossRevenue, orderProductCost } from "@/lib/order-financials";
import { expenseTypeLabel } from "@/lib/expense-labels";
import { getSettings } from "@/services/settings/settings.service";

export const EXPORT_HEADER = [
  "თარიღი",
  "წყარო",
  "მიმართულება",
  "თანხა (₾)",
  "კატეგორია",
  "აღწერა",
  "კურიერის საფასური (₾)",
  "თვითღირებულება (₾)",
  "ID",
];

type Row = [string, string, string, number, string, string, number | null, number | null, string];

/**
 * Every money movement of one month for the accountant, oldest first:
 * - "ბანკი": every bank entry (courier transfers, expenses, refunds, purchase payments, loan repayments);
 * - "დამფუძნებელი": what the founder paid personally (the company owes it back);
 * - "გაყიდვა" / "უარი": delivered orders (revenue, courier fee, cost of goods) and refused parcels' fees.
 */
export async function monthMoneyRows(requested: YearMonth | null, now = new Date()) {
  const { timeZone } = await getSettings();
  const thisMonth = yearMonthInZone(now, timeZone);
  const chosen = requested && monthIndex(requested) <= monthIndex(thisMonth) ? requested : thisMonth;
  const { start, end, year, month } = monthRangeInZone(now, timeZone, monthIndex(chosen) - monthIndex(thisMonth));
  const inMonth = { gte: start, lt: end };

  const [bank, founder, delivered, refused] = await Promise.all([
    prisma.bankTransaction.findMany({
      where: { createdAt: inMonth },
      include: {
        expense: true,
        remittance: { include: { courier: true } },
        order: { select: { customerName: true, productTitle: true } },
        purchasePayment: { include: { purchase: { select: { supplier: true } } } },
        founderLoan: true,
      },
    }),
    prisma.founderLoanTransaction.findMany({
      where: { createdAt: inMonth, bankTransactionId: null },
      include: { expense: true, purchasePayment: { include: { purchase: { select: { supplier: true } } } } },
    }),
    prisma.order.findMany({ where: { status: { in: [OrderStatus.DELIVERED, OrderStatus.RETURNED] }, deliveredAt: inMonth } }),
    prisma.order.findMany({ where: { status: OrderStatus.REFUSED, refusedAt: inMonth } }),
  ]);

  const day = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  const rows: { at: Date; row: Row }[] = [];

  for (const t of bank) {
    const [category, what] =
      t.remittance ? ["კურიერის ანგარიშსწორება", t.remittance.courier?.name ?? "კურიერი"]
      : t.expense ? [expenseTypeLabel(t.expense.type), t.expense.description ?? ""]
      : t.order ? ["თანხის დაბრუნება მომხმარებელს", `${t.order.customerName} · ${t.order.productTitle ?? ""}`]
      : t.purchasePayment ? ["შესყიდვის გადახდა", t.purchasePayment.purchase.supplier ?? ""]
      : t.founderLoan ? ["დამფუძნებლის ვალის დაფარვა", ""]
      : ["სხვა", ""];
    rows.push({
      at: t.createdAt,
      row: [day(t.createdAt), "ბანკი", t.type === "IN" ? "შემოსავალი" : "გასავალი", t.amount, category, [what, t.note].filter(Boolean).join(" · "), null, null, t.id],
    });
  }

  for (const f of founder) {
    const [category, what] =
      f.expense ? [expenseTypeLabel(f.expense.type), f.expense.description ?? ""]
      : f.purchasePayment ? ["შესყიდვის გადახდა", f.purchasePayment.purchase.supplier ?? ""]
      : ["დამფუძნებლის ვალი", ""];
    rows.push({
      at: f.createdAt,
      row: [
        day(f.createdAt), "დამფუძნებელი",
        f.type === "COMPANY_OWES_FOUNDER" ? "დამფუძნებელმა გადაიხადა" : "დაუბრუნდა დამფუძნებელს",
        f.amount, category, [what, f.note].filter(Boolean).join(" · "), null, null, f.id,
      ],
    });
  }

  for (const o of delivered) {
    rows.push({
      at: o.deliveredAt!,
      row: [
        day(o.deliveredAt!), "გაყიდვა", "შემოსავალი", orderGrossRevenue(o), "მიტანილი შეკვეთა",
        `${o.customerName} · ${o.productTitle ?? ""} · ${o.deliveredQuantity ?? o.quantity} ც.`,
        o.shippingFee + o.additionalCosts, orderProductCost(o), o.id,
      ],
    });
  }

  for (const o of refused) {
    rows.push({
      at: o.refusedAt!,
      row: [
        day(o.refusedAt!), "უარი", "გასავალი", failedDeliveryCost(o), "უარი ადგილზე (კურიერის საფასური)",
        `${o.customerName} · ${o.productTitle ?? ""}`, null, null, o.id,
      ],
    });
  }

  rows.sort((a, b) => a.at.getTime() - b.at.getTime());
  return { year, month, rows: rows.map((r) => r.row) };
}
