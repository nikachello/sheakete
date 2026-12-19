import { pageAccess } from "@/lib/admin-auth";
import { getSettings } from "@/services/settings/settings.service";
import {
  listActivePlaces,
  listProductWeights,
  listRates,
  placesStatus,
} from "@/services/settings/courier.service";
import { getProducts } from "@/actions/admin/products-actions";
import { AlertsSection, CallsSection, DeliverySection, ShopSection } from "@/components/admin/settings/SettingsSections";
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
import { SegmentLink } from "@/components/admin/ui/segmented";

// The browser tab names the page, so several admin tabs can be told apart.
export const metadata = { title: "პარამეტრები" };

export const dynamic = "force-dynamic";

const TABS = [
  { id: "general", label: "ზოგადი" },
  { id: "calls", label: "ზარები" },
  { id: "delivery", label: "მიწოდება და კურიერები" },
  { id: "ads", label: "რეკლამა" },
  { id: "tools", label: "ხელსაწყოები" },
] as const;
type Tab = (typeof TABS)[number]["id"];

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  await pageAccess("settings");
  const { tab: raw } = await searchParams;
  const tab: Tab = TABS.some((t) => t.id === raw) ? (raw as Tab) : "general";
  const settings = await getSettings();

  return (
    <Page title="პარამეტრები" className="max-w-[960px]">
      <nav aria-label="პარამეტრების განყოფილებები" className="-mt-2 flex flex-wrap items-center gap-0.5 border-b border-zinc-200 pb-2">
        {TABS.map((t) => (
          <SegmentLink key={t.id} href={`/admin/settings?tab=${t.id}`} active={tab === t.id}>{t.label}</SegmentLink>
        ))}
      </nav>

      {tab === "general" && (
        <>
          <ShopSection settings={settings} />
          <AlertsSection settings={settings} />
        </>
      )}
      {tab === "calls" && <CallsSection settings={settings} />}
      {tab === "delivery" && <DeliveryTab settings={settings} />}
      {tab === "ads" && <AdsTab settings={settings} />}
      {tab === "tools" && <CostRepairCard />}
    </Page>
  );
}

type SettingsData = Awaited<ReturnType<typeof getSettings>>;

async function productOptions() {
  const products = await getProducts().catch(() => [] as { _id: string; title: string }[]);
  return (products as { _id: string; title: string }[]).map((p) => ({ id: p._id, title: p.title }));
}

async function DeliveryTab({ settings }: { settings: SettingsData }) {
  const [rates, status, places, weights, products, couriers] = await Promise.all([
    listRates(), placesStatus(), listActivePlaces(), listProductWeights(), productOptions(), listCouriers(),
  ]);
  const municipalities = [...new Set(places.map((p) => p.municipality))].sort((a, b) => a.localeCompare(b, "ka"));
  return (
    <>
      <DeliverySection settings={settings} municipalities={municipalities} />
      <CouriersCard couriers={couriers.map(({ id, name, active, isDefault, deductsFees }) => ({ id, name, active, isDefault, deductsFees }))} />
      <CourierRatesGrid rates={rates} />
      <CourierPlacesCard
        active={status.active}
        lastSyncedAt={status.lastSyncedAt?.toISOString() ?? null}
        url={settings.courierPlacesUrl}
      />
      <ProductWeights products={products} weights={weights} defaultUnitWeightKg={settings.defaultUnitWeightKg} />
    </>
  );
}

async function AdsTab({ settings }: { settings: SettingsData }) {
  const [adStatus, campaigns, products] = await Promise.all([
    adSyncStatus(), listAdCampaigns(settings.timeZone), productOptions(),
  ]);
  const now = new Date();
  // Meta keeps ~37 months of insights; offer the last 24 for re-reading.
  const adMonths = Array.from({ length: 24 }, (_, i) => {
    const r = monthRangeInZone(now, settings.timeZone, -i);
    return { year: r.year, month: r.month };
  });
  return (
    <MetaAdsCard
      accountId={settings.metaAdAccountId}
      payer={settings.metaAdsPayer}
      status={adStatus}
      campaigns={campaigns}
      products={products}
      months={adMonths}
    />
  );
}
