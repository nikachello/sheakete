import { requireAdmin } from "@/lib/admin-auth";
import { courierAccounts, listSettlements } from "@/services/couriers/settlement.service";
import { Page } from "@/components/admin/ui/page";
import { CourierAccounts } from "@/components/admin/remittances/CourierAccounts";

export const dynamic = "force-dynamic";

export default async function CourierSettlementPage() {
  await requireAdmin();
  const [accounts, settlements] = await Promise.all([courierAccounts(), listSettlements()]);
  return (
    <Page title="კურიერთან ანგარიშსწორება">
      <CourierAccounts accounts={accounts} settlements={settlements} />
    </Page>
  );
}
