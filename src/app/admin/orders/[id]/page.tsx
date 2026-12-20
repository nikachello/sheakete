import Link from "next/link";
import { notFound } from "next/navigation";
import { Phone } from "lucide-react";
import { pageAccess } from "@/lib/admin-auth";
import { getOrderPage } from "@/services/customers/customer.service";
import { CustomerOrders, StandingBadge, customerLine } from "@/components/admin/customers/CustomerOrders";
import { HistoryList } from "@/components/admin/orders/OrderHistoryDialog";
import { OrderEditButton } from "@/components/admin/orders/OrderEditDialog";
import { OrderStageCell, StageBadge } from "@/components/admin/orders/table/OrderStageCell";
import type { OrderHistoryEntry } from "@/actions/admin/orders-actions";
import type { OrderEventData } from "@/lib/orders/history";
import { Page } from "@/components/admin/ui/page";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardHeaderRow, CardTitle } from "@/components/ui/card";
import { isLeadStage } from "@/lib/orders/stages";
import { PAYMENT_LABELS } from "@/lib/orders/payment-labels";
import { failedDeliveryCost, orderGrossRevenue, orderProductCost, orderProfit } from "@/lib/order-financials";
import { orderCode } from "@/lib/order-code";
import { formatMoney } from "@/lib/money";
import { formatPhone } from "@/lib/phone";
import { formatDateTime } from "@/lib/format-date";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { getBlocklist } from "@/services/customers/blocklist.service";
import { findBlocked } from "@/lib/blocklist";
import { orderSmsLog } from "@/services/sms/sms.service";
import { OrderSmsCard } from "@/components/admin/sms/OrderSmsCard";

export const metadata = { title: "შეკვეთა" };
export const dynamic = "force-dynamic";

const money = formatMoney;

function Line({ label, value, strong, negative }: { label: string; value: string; strong?: boolean; negative?: boolean }) {
  const td = cn("py-1.5", strong && "border-t border-zinc-200 font-bold");
  return (
    <tr>
      <td className={cn(td, "pr-3")}>{label}</td>
      <td className={cn(td, "text-right", negative && "text-red-700")}>{value}</td>
    </tr>
  );
}

/** One order on its own page: what was ordered, the money, who it is for, and everything that happened to it. */
export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  await pageAccess("orders");
  const found = await getOrderPage((await params).id);
  if (!found) notFound();
  const { order: full, customer } = found;
  const { events, courier, ...order } = full;
  const lead = isLeadStage(order.status) || (order.status === "CANCELLED" && order.type === "LEAD");
  const delivered = order.status === "DELIVERED";
  const cameBack = order.status === "REFUSED" || order.status === "RETURNED";
  const units = order.deliveredQuantity ?? order.quantity;
  const entries: OrderHistoryEntry[] = events.map((e) => ({
    id: e.id, createdAt: e.createdAt.toISOString(), kind: e.kind, fromStatus: e.fromStatus, toStatus: e.toStatus,
    actor: e.actor, summary: e.summary, data: (e.data as OrderEventData | null) ?? null,
  }));
  const place = [order.city, order.address].filter(Boolean).join(", ");
  const blocked = findBlocked(await getBlocklist(), order.customerPhone);
  const smsLog = await orderSmsLog(order.id);

  return (
    <Page
      title={<span className="flex flex-wrap items-center gap-2">
        {order.customerName}
        <span className="font-mono text-body font-normal text-zinc-500">{orderCode(order.id)}</span>
        {lead ? <StageBadge order={order} /> : <OrderStageCell order={order} />}
      </span>}
      subtitle={<>
        <Link href={lead ? "/admin/leads" : "/admin/orders"} className="hover:underline">{lead ? "ლიდები" : "შეკვეთები"}</Link>
        {" "}/ {lead ? "განაცხადი" : "შეკვეთა"} · შემოვიდა {formatDateTime(order.createdAt)}
      </>}
      actions={<>
        {isLeadStage(order.status) && (
          <Button variant="outline" asChild><Link href={`/admin/calls?lead=${order.id}`}><Phone />ზარების ეკრანზე გახსნა</Link></Button>
        )}
        <OrderEditButton order={order} />
      </>}
    >
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-5">
          <Card>
            <CardHeader><CardTitle>შეკვეთა</CardTitle></CardHeader>
            <CardContent>
              <p>
                <b>{order.productTitle ?? "პროდუქტი მითითებული არ არის"}</b> × {order.quantity}
                {order.deliveredQuantity != null && order.deliveredQuantity !== order.quantity && (
                  <span className="text-zinc-500"> (მყიდველმა დაიტოვა {order.deliveredQuantity})</span>
                )}
              </p>
              {order.comboDetails && <p className="text-zinc-600">{order.comboDetails}</p>}
              <table className="mt-3 w-full text-body tabular-nums">
                <tbody>
                  <Line label={delivered ? "მყიდველმა გადაიხადა" : "ასაღები თანხა"} value={money(delivered ? orderGrossRevenue(order) : order.expectedPrice)} />
                  {!lead && <Line label={`პროდუქტის თვითღირებულება${units > 1 ? ` (${units} ერთეული)` : ""}`} value={`−${money(orderProductCost(order))}`} />}
                  {!lead && <Line label="კურიერის საფასური" value={`−${money(order.shippingFee)}`} />}
                  {!lead && order.additionalCosts > 0 && <Line label="დამატებითი ხარჯი" value={`−${money(order.additionalCosts)}`} />}
                  {delivered && <Line label="მოგება რეკლამამდე" value={money(orderProfit(order))} strong negative={orderProfit(order) < 0} />}
                  {cameBack && <Line label="დაიკარგა (ამანათი უკან მოვიდა)" value={`−${money(failedDeliveryCost(order))}`} strong negative />}
                </tbody>
              </table>
              {!lead && (
                <p className="mt-3 text-caption text-zinc-500">
                  გადახდა: {PAYMENT_LABELS[order.paymentStatus]}
                  {courier && <> · კურიერი: {courier.name}</>}
                  {order.deliveredAt && <> · მიტანილია {formatDateTime(order.deliveredAt)}</>}
                </p>
              )}
            </CardContent>
          </Card>

          {order.notes && (
            <Card>
              <CardHeader><CardTitle>შენიშვნები</CardTitle></CardHeader>
              <CardContent><p className="whitespace-pre-line">{order.notes}</p></CardContent>
            </Card>
          )}

          <Card>
            <CardHeader><CardTitle>ისტორია</CardTitle></CardHeader>
            <CardContent><HistoryList entries={entries} /></CardContent>
          </Card>
        </div>

        <div className="space-y-5">
          <Card>
            <CardHeaderRow
              title="მყიდველი"
              actions={<Button size="sm" variant="outline" asChild><a href={`tel:${order.customerPhone}`}><Phone />დარეკვა</a></Button>}
            />
            <CardContent className="space-y-2">
              <p className="tabular-nums">{formatPhone(order.customerPhone)}</p>
              <p className={place ? undefined : "text-zinc-500"}>{place || "მისამართი დასაზუსტებელია"}</p>
              {customer && (
                <div className="space-y-1 border-t border-zinc-100 pt-2">
                  <div className="flex flex-wrap gap-1.5">
                    <StandingBadge standing={customer.summary.standing} />
                    {blocked && <Badge tone="critical" title={blocked.note || undefined}>შავ სიაშია</Badge>}
                  </div>
                  {customerLine(customer.summary) && <p className="text-caption text-zinc-500">{customerLine(customer.summary)}</p>}
                </div>
              )}
            </CardContent>
          </Card>

          <OrderSmsCard orderId={order.id} shipped={order.status === "SHIPPED"} messages={smsLog} />

          {customer && customer.orders.length > 1 && (
            <Card>
              <CardHeaderRow
                title={`ამ ნომრის ყველა შეკვეთა (${customer.orders.length})`}
                actions={<Link href={`/admin/customers/${customer.key}`} className="text-caption text-zinc-600 underline underline-offset-2 hover:text-zinc-900">მყიდველის გვერდი</Link>}
              />
              <div className="border-t border-zinc-200"><CustomerOrders orders={customer.orders} currentId={order.id} /></div>
            </Card>
          )}
          {customer && customer.orders.length === 1 && (
            <p className="px-1 text-caption text-zinc-500">
              ამ ნომრით სხვა შეკვეთა არ ყოფილა. <Link href={`/admin/customers/${customer.key}`} className="underline underline-offset-2">მყიდველის გვერდი</Link>
            </p>
          )}
        </div>
      </div>
    </Page>
  );
}
