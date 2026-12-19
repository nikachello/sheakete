import { pageAccess } from "@/lib/admin-auth";
import { courierAccounts, listSettlements } from "@/services/couriers/settlement.service";
import { Page } from "@/components/admin/ui/page";
import { CourierAccounts } from "@/components/admin/remittances/CourierAccounts";

// The browser tab names the page, so several admin tabs can be told apart.
export const metadata = { title: "კურიერთან ანგარიში" };

export const dynamic = "force-dynamic";

export default async function CourierSettlementPage() {
  await pageAccess("remittances");
  const [accounts, settlements] = await Promise.all([courierAccounts(), listSettlements()]);
  return (
    <Page title="კურიერთან ანგარიში">
      <CourierAccounts accounts={accounts} settlements={settlements} />
    </Page>
  );
}
