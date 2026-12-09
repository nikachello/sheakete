import { requireAdmin } from "@/lib/admin-auth";
import { courierAccounts, listSettlements } from "@/services/couriers/settlement.service";
import { CourierAccounts } from "@/components/admin/remittances/CourierAccounts";

export const dynamic = "force-dynamic";

export default async function CourierSettlementPage() {
  await requireAdmin();
  const [accounts, settlements] = await Promise.all([courierAccounts(), listSettlements()]);
  return (
    <div className="space-y-6 pb-10 max-w-6xl">
      <CourierAccounts accounts={accounts} settlements={settlements} />
    </div>
  );
}
