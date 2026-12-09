import { requireAdmin } from "@/lib/admin-auth";
import { getSettings } from "@/services/settings/settings.service";
import {
  listActivePlaces,
  listProductWeights,
  listRates,
  placesStatus,
} from "@/services/settings/courier.service";
import { getProducts } from "@/actions/admin/products-actions";
import { GeneralSettingsForm } from "@/components/admin/settings/GeneralSettingsForm";
import { CourierRatesGrid } from "@/components/admin/settings/CourierRatesGrid";
import { CourierPlacesCard } from "@/components/admin/settings/CourierPlacesCard";
import { ProductWeights } from "@/components/admin/settings/ProductWeights";
import { CostRepairCard } from "@/components/admin/settings/CostRepairCard";
import { CouriersCard } from "@/components/admin/settings/CouriersCard";
import { listCouriers } from "@/services/couriers/settlement.service";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  await requireAdmin();
  const [settings, rates, status, places, weights, products, couriers] = await Promise.all([
    getSettings(),
    listRates(),
    placesStatus(),
    listActivePlaces(),
    listProductWeights(),
    getProducts().catch(() => [] as { _id: string; title: string }[]),
    listCouriers(),
  ]);
  const municipalities = [...new Set(places.map((p) => p.municipality))].sort((a, b) => a.localeCompare(b, "ka"));

  return (
    <div className="space-y-6 pb-10 max-w-5xl">
      <h1 className="text-3xl font-bold">პარამეტრები</h1>
      <GeneralSettingsForm settings={settings} municipalities={municipalities} />
      <CouriersCard couriers={couriers.map(({ id, name, active, isDefault, deductsFees }) => ({ id, name, active, isDefault, deductsFees }))} />
      <CourierRatesGrid rates={rates} />
      <CourierPlacesCard
        active={status.active}
        lastSyncedAt={status.lastSyncedAt?.toISOString() ?? null}
        url={settings.courierPlacesUrl}
      />
      <ProductWeights
        products={(products as { _id: string; title: string }[]).map((p) => ({ id: p._id, title: p.title }))}
        weights={weights}
        defaultUnitWeightKg={settings.defaultUnitWeightKg}
      />
      <CostRepairCard />
    </div>
  );
}
