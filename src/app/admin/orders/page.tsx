import { getOrders, getOrdersStats } from "@/actions/admin/orders-actions";
import { AddOrderDialog } from "@/components/admin/orders/AddNewOrderDialog";
import { Page } from "@/components/admin/ui/page";
import { Stat, StatGrid } from "@/components/admin/ui/stat";
import { OrdersTableComplete } from "@/components/admin/orders/table/Table";

// The browser tab names the page, so several admin tabs can be told apart.
export const metadata = { title: "შეკვეთები" };

export const dynamic = "force-dynamic";

export default async function OrdersPage() {
  const [ordersRes, statsRes] = await Promise.all([
    getOrders(),
    getOrdersStats(),
  ]);

  if (!ordersRes.success || !ordersRes.data) {
    throw new Error("Failed to load orders");
  }

  if (!statsRes.success || !statsRes.data) {
    throw new Error("Failed to load stats");
  }

  const stats = statsRes.data;

  return (
    <Page title="შეკვეთები" wide fill actions={<AddOrderDialog />}>
      <StatGrid>
        <Stat label="გასაგზავნი" value={stats.readyToShip.count} />
        <Stat label="გზაში" value={stats.inTransit.count} />
        <Stat label="მიწოდებული (თვე)" value={stats.thisMonthDelivered} />
        <Stat label="ყველა" value={ordersRes.data.length} />
      </StatGrid>
      <OrdersTableComplete orders={ordersRes.data} />
    </Page>
  );
}
