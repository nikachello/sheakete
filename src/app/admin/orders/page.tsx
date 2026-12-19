import { getOrders } from "@/actions/admin/orders-actions";
import { AddOrderDialog } from "@/components/admin/orders/AddNewOrderDialog";
import { Page } from "@/components/admin/ui/page";
import { OrdersTableComplete } from "@/components/admin/orders/table/Table";

// The browser tab names the page, so several admin tabs can be told apart.
export const metadata = { title: "შეკვეთები" };

export const dynamic = "force-dynamic";

export default async function OrdersPage() {
  const ordersRes = await getOrders();
  if (!ordersRes.success || !ordersRes.data) {
    throw new Error("Failed to load orders");
  }

  // The counts live on the table's tabs, so the table gets the whole height of the screen.
  return (
    <Page title="შეკვეთები" wide fill actions={<AddOrderDialog />}>
      <OrdersTableComplete orders={ordersRes.data} />
    </Page>
  );
}
