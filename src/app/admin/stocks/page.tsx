import { pageAccess } from "@/lib/admin-auth";
import {
  getStockLevels,
  getLowStockAlerts,
} from "@/actions/admin/stock-actions";
import { getABCAnalysis } from "@/actions/admin/stock-analytics-actions";
import { ABCGrid } from "@/components/admin/stocks/abc-grid";
import { AddStockDialog } from "@/components/admin/stocks/AddStockDialog";
import { StockAlerts } from "@/components/admin/stocks/stock-alerts";
import { StockList } from "@/components/admin/stocks/stock-list";
import { RecountReservationsButton } from "@/components/admin/stocks/RecountReservationsButton";
import { Card, CardHeaderRow } from "@/components/ui/card";
import { Banner } from "@/components/ui/alert";
import { Page } from "@/components/admin/ui/page";
import { Stat, StatGrid } from "@/components/admin/ui/stat";
import { formatMoney } from "@/lib/money";

// The browser tab names the page, so several admin tabs can be told apart.
export const metadata = { title: "მარაგი" };

export const dynamic = "force-dynamic";

export default async function StocksPage() {
  await pageAccess("stocks");
  const [stocks, alerts, abcData] = await Promise.all([
    getStockLevels(),
    getLowStockAlerts(),
    getABCAnalysis(3),
  ]);

  if (
    !stocks.success ||
    !stocks.data ||
    !alerts.success ||
    !alerts.data ||
    !abcData.success ||
    !abcData.data
  ) {
    return <Banner tone="critical">მარაგის ჩატვირთვა ვერ მოხერხდა. განაახლეთ გვერდი.</Banner>;
  }

  const totalValue = stocks.data.reduce(
    (sum, s) => sum + (s.quantityOnHand || 0) * (s.averageCost || 0),
    0
  );

  const lowStockCount = stocks.data.filter(
    (s) => (s.quantityOnHand || 0) <= 10
  ).length;
  const severity = Object.fromEntries(alerts.data.map((a) => [a.productId, a.severity]));
  const reservedLooksWrong = stocks.data.some((s) => s.quantityReserved < 0);
  const outOfStockCount = stocks.data.filter(
    (s) => (s.quantityOnHand || 0) === 0
  ).length;

  return (
    <Page title="მარაგი" actions={<AddStockDialog />}>
      <StatGrid>
        <Stat label="პროდუქტები" value={stocks.data.length} hint="რომლებსაც ვითვლით" />
        <Stat label="მარაგის ღირებულება" value={formatMoney(totalValue)} hint="თვითღირებულებით" />
        <Stat label="დაბალი მარაგი" value={lowStockCount} hint="10 ცალი ან ნაკლები" tone={lowStockCount > 0 ? "warning" : "default"} />
        <Stat label="ამოწურული" value={outOfStockCount} hint="0 ცალი" tone={outOfStockCount > 0 ? "critical" : "default"} />
      </StatGrid>

      {reservedLooksWrong && (
        <Banner tone="critical" actions={<RecountReservationsButton />}>
          დარეზერვებული რაოდენობა უარყოფითია, ამიტომ ხელმისაწვდომი მარაგი არასწორად ჩანდა. გადათვლა რეზერვს
          დადასტურებული შეკვეთებიდან თავიდან დაითვლის.
        </Banner>
      )}

      {alerts.success && alerts.data.length > 0 && (
        <Card>
          <CardHeaderRow title={`მარაგის შეხსენება · ${alerts.data.length}`} />
          <StockAlerts alerts={alerts.data} />
        </Card>
      )}

      <Card className="overflow-hidden">
        <CardHeaderRow title="ყველა პროდუქტი" />
        <StockList stocks={stocks.data} severity={severity} />
      </Card>

      {abcData.success && (
        <Card className="overflow-hidden">
          <CardHeaderRow title="ABC ანალიზი" description="ბოლო 3 თვის შემოსავლით. A პროდუქტები შემოსავლის უმეტესობას იძლევა." />
          <ABCGrid data={abcData.data} />
        </Card>
      )}
    </Page>
  );
}
