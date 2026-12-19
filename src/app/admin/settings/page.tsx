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
import { MetaAdsCard } from "@/components/admin/settings/MetaAdsCard";
import { adSyncStatus, listAdCampaigns } from "@/services/ads/meta-ads.service";
import { monthRangeInZone } from "@/lib/time";
import { Page } from "@/components/admin/ui/page";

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
  const [adStatus, campaigns] = await Promise.all([adSyncStatus(), listAdCampaigns(settings.timeZone)]);
  const now = new Date();
  // Meta keeps ~37 months of insights; offer the last 24 for re-reading.
  const adMonths = Array.from({ length: 24 }, (_, i) => {
    const r = monthRangeInZone(now, settings.timeZone, -i);
    return { year: r.year, month: r.month };
  });
  const productOptions = (products as { _id: string; title: string }[]).map((p) => ({ id: p._id, title: p.title }));
  const municipalities = [...new Set(places.map((p) => p.municipality))].sort((a, b) => a.localeCompare(b, "ka"));

  return (
    <Page title="პარამეტრები" className="max-w-[960px]">
      <GeneralSettingsForm settings={settings} municipalities={municipalities} />
      <CouriersCard couriers={couriers.map(({ id, name, active, isDefault, deductsFees }) => ({ id, name, active, isDefault, deductsFees }))} />
      <MetaAdsCard
        accountId={settings.metaAdAccountId}
        payer={settings.metaAdsPayer}
        status={adStatus}
        campaigns={campaigns}
        products={productOptions}
        months={adMonths}
      />
      <CourierRatesGrid rates={rates} />
      <CourierPlacesCard
        active={status.active}
        lastSyncedAt={status.lastSyncedAt?.toISOString() ?? null}
        url={settings.courierPlacesUrl}
      />
      <ProductWeights
        products={productOptions}
        weights={weights}
        defaultUnitWeightKg={settings.defaultUnitWeightKg}
      />
      <CostRepairCard />
    </Page>
  );
}
