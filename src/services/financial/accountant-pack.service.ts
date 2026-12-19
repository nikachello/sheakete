import { OrderStatus } from "@prisma-client";
import { prisma } from "@/lib/prisma";
import { monthRangeInZone, yearMonthInZone } from "@/lib/time";
import { monthIndex, monthName, type YearMonth } from "@/lib/months";
import { failedDeliveryCost, orderGrossRevenue, orderProductCost, orderProfit } from "@/lib/order-financials";
import { expenseTypeLabel } from "@/lib/expense-labels";
import { PAYMENT_LABELS } from "@/lib/orders/payment-labels";
import { STAGE_LABELS } from "@/lib/orders/stages";
import { orderCode } from "@/lib/order-code";
import { getSettings } from "@/services/settings/settings.service";
import { EXPORT_HEADER, monthMoneyRows } from "@/services/financial/month-export.service";
import type { Cell, Sheet } from "@/lib/xlsx";

/**
 * One month for the accountant as workbook sheets: a summary, every money
 * movement, the orders that finished in the month, courier transfers,
 * expenses, and the stock on hand at the moment of export.
 */
export async function accountantPack(requested: YearMonth | null, now = new Date()): Promise<{ year: number; month: number; sheets: Sheet[] }> {
  const { timeZone, shopName } = await getSettings();
  const thisMonth = yearMonthInZone(now, timeZone);
  const chosen = requested && monthIndex(requested) <= monthIndex(thisMonth) ? requested : thisMonth;
  const { start, end, year, month } = monthRangeInZone(now, timeZone, monthIndex(chosen) - monthIndex(thisMonth));
  const inMonth = { gte: start, lt: end };
  const day = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

  const [money, orders, transfers, expenses, stock] = await Promise.all([
    monthMoneyRows(chosen, now),
    // Orders whose outcome falls in the month: delivered, refused at the door, or returned later.
    prisma.order.findMany({
      where: {
        OR: [
          { status: { in: [OrderStatus.DELIVERED, OrderStatus.RETURNED] }, deliveredAt: inMonth },
          { status: OrderStatus.REFUSED, refusedAt: inMonth },
        ],
      },
      include: { courier: { select: { name: true } } },
    }),
    prisma.remittance.findMany({
      where: { dateReceived: inMonth },
      orderBy: { dateReceived: "asc" },
      include: { courier: { select: { name: true } }, _count: { select: { orders: true } } },
    }),
    prisma.expense.findMany({ where: { month, year }, orderBy: { createdAt: "asc" } }),
    prisma.stock.findMany({ orderBy: { productTitle: "asc" } }),
  ]);

  const outcomeAt = (o: (typeof orders)[number]) => (o.status === OrderStatus.REFUSED ? o.refusedAt! : o.deliveredAt!);
  const sorted = [...orders].sort((a, b) => outcomeAt(a).getTime() - outcomeAt(b).getTime());
  const delivered = sorted.filter((o) => o.status === OrderStatus.DELIVERED);
  const sum = (ns: number[]) => ns.reduce((a, b) => a + b, 0);
  const revenue = sum(delivered.map(orderGrossRevenue));
  const cogs = sum(delivered.map(orderProductCost));
  const courierFees = sum(delivered.map((o) => o.shippingFee + o.additionalCosts));
  const lost = sum(sorted.map(failedDeliveryCost));
  const spent = sum(expenses.map((e) => e.amount));
  const units = sum(delivered.map((o) => o.deliveredQuantity ?? o.quantity));

  const summary: Cell[][] = [
    ["მაღაზია", shopName],
    ["თვე", monthName(year, month)],
    ["ფაილი შეიქმნა", day(now)],
    [],
    ["მიტანილი შეკვეთა", delivered.length],
    ["გაყიდული ერთეული", units],
    ["შემოსავალი (მიტანილი), ₾", revenue],
    ["პროდუქტის თვითღირებულება, ₾", cogs],
    ["კურიერის საფასური მიტანილებზე, ₾", courierFees],
    ["უკან მოსული ამანათი", sorted.length - delivered.length],
    ["დანაკარგი უკან მოსულ ამანათებზე, ₾", lost],
    ["ხარჯები (ხარჯების გვერდიდან), ₾", spent],
    ["მოგება ხარჯების შემდეგ, ₾", revenue - cogs - courierFees - lost - spent],
    [],
    ["კურიერის ჩარიცხვა ბანკში, ₾", sum(transfers.filter((t) => t.direction === "FROM_COURIER").map((t) => t.totalAmount))],
    ["გადარიცხული კურიერისთვის, ₾", sum(transfers.filter((t) => t.direction !== "FROM_COURIER").map((t) => t.totalAmount))],
    ["მარაგის ღირებულება ფაილის შექმნისას, ₾", sum(stock.map((s) => s.quantityOnHand * (s.averageCost ?? 0)))],
  ];

  return {
    year, month,
    sheets: [
      { name: "შეჯამება", header: ["მაჩვენებელი", "მნიშვნელობა"], rows: summary, widths: [44, 22] },
      { name: "ფულის მოძრაობა", header: EXPORT_HEADER, rows: money.rows, widths: [12, 16, 24, 12, 30, 48, 20, 18, 38] },
      {
        name: "შეკვეთები",
        header: ["შედეგის თარიღი", "ნომერი", "სტატუსი", "მყიდველი", "ტელეფონი", "ქალაქი", "პროდუქტი", "შეკვეთილი ერთ.", "დატოვებული ერთ.",
          "გადაიხადა (₾)", "თვითღირებულება (₾)", "კურიერის საფასური (₾)", "დანაკარგი (₾)", "მოგება (₾)", "გადახდა", "კურიერი", "ID"],
        rows: sorted.map((o) => {
          const ok = o.status === OrderStatus.DELIVERED;
          return [
            day(outcomeAt(o)), orderCode(o.id), STAGE_LABELS[o.status], o.customerName, o.customerPhone, o.city, o.productTitle,
            o.quantity, ok ? o.deliveredQuantity ?? o.quantity : 0,
            ok ? orderGrossRevenue(o) : 0, ok ? orderProductCost(o) : 0, ok ? o.shippingFee + o.additionalCosts : 0,
            failedDeliveryCost(o), ok ? orderProfit(o) : -failedDeliveryCost(o),
            PAYMENT_LABELS[o.paymentStatus], o.courier?.name, o.id,
          ];
        }),
        widths: [14, 10, 16, 24, 16, 16, 28, 14, 14, 14, 18, 20, 14, 12, 22, 18, 38],
      },
      {
        name: "კურიერის ჩარიცხვები",
        header: ["თარიღი", "კურიერი", "მიმართულება", "თანხა (₾)", "შეკვეთების რაოდენობა", "ბანკის მითითება", "შენიშვნა", "ID"],
        rows: transfers.map((t) => [
          day(t.dateReceived), t.courier?.name, t.direction === "FROM_COURIER" ? "კურიერმა ჩარიცხა" : "ჩვენ გადავურიცხეთ",
          t.totalAmount, t._count.orders, t.bankReference, t.notes, t.id,
        ]),
        widths: [12, 20, 22, 12, 22, 22, 36, 38],
      },
      {
        name: "ხარჯები",
        header: ["ჩაწერის თარიღი", "კატეგორია", "თანხა (₾)", "აღწერა", "მითითება", "გადახდილია ბანკიდან", "ID"],
        rows: expenses.map((e) => [day(e.createdAt), expenseTypeLabel(e.type), e.amount, e.description, e.reference, e.paidFromBank ? "კი" : "არა", e.id]),
        widths: [16, 22, 12, 44, 26, 22, 38],
      },
      {
        name: "მარაგი",
        header: ["პროდუქტი", "საწყობში", "დაჯავშნილი", "საშუალო თვითღირებულება (₾)", "ღირებულება (₾)"],
        rows: stock.map((s) => [s.productTitle, s.quantityOnHand, s.quantityReserved, s.averageCost ?? 0, s.quantityOnHand * (s.averageCost ?? 0)]),
        widths: [36, 12, 14, 28, 16],
      },
    ],
  };
}
