import { pageAccess } from "@/lib/admin-auth";
import { listPurchases } from "@/services/purchases/purchase.service";
import { listProductWeights } from "@/services/settings/courier.service";
import { getSettings } from "@/services/settings/settings.service";
import { getProducts } from "@/actions/admin/products-actions";
import { PurchasesView } from "@/components/admin/purchases/PurchasesView";

// The browser tab names the page, so several admin tabs can be told apart.
export const metadata = { title: "შესყიდვები" };

export const dynamic = "force-dynamic";

export default async function PurchasesPage() {
  await pageAccess("purchases");
  const [purchases, products, weights, settings] = await Promise.all([
    listPurchases(),
    getProducts().catch(() => [] as { _id: string; title: string }[]),
    listProductWeights(),
    getSettings(),
  ]);

  return (
    <div className="mx-auto w-full max-w-[1200px] space-y-5">
      <PurchasesView
        purchases={purchases}
        products={(products as { _id: string; title: string }[]).map((p) => ({ id: p._id, title: p.title }))}
        weights={weights}
        defaultUnitWeightKg={settings.defaultUnitWeightKg}
      />
    </div>
  );
}
