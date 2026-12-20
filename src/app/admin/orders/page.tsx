import { pageAccess } from "@/lib/admin-auth";
import { getOrders } from "@/actions/admin/orders-actions";
import { AddOrderDialog } from "@/components/admin/orders/AddNewOrderDialog";
import { Page } from "@/components/admin/ui/page";
import { OrdersTableComplete } from "@/components/admin/orders/table/Table";
import { getSettings } from "@/services/settings/settings.service";
import { dayInZone } from "@/lib/ad-spend";
import { flagsForOrders } from "@/services/orders/order-flags.service";

// The browser tab names the page, so several admin tabs can be told apart.
export const metadata = { title: "შეკვეთები" };

export const dynamic = "force-dynamic";

export default async function OrdersPage() {
  await pageAccess("orders");
  const [ordersRes, { timeZone }] = await Promise.all([getOrders(), getSettings()]);
  if (!ordersRes.success || !ordersRes.data) {
    throw new Error("Failed to load orders");
  }
  // What needs attention today (late to ship, late parcels, courier hasn't paid).
  const flags = await flagsForOrders(ordersRes.data);

  // The counts live on the table's tabs, so the table gets the whole height of the screen.
  return (
    <Page title="შეკვეთები" wide fill actions={<AddOrderDialog />}>
      <OrdersTableComplete orders={ordersRes.data} flags={flags} today={dayInZone(new Date(), timeZone)} timeZone={timeZone} />
    </Page>
  );
}
