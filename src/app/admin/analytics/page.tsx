import { RefreshCw } from "lucide-react";
import { requireAdmin } from "@/lib/admin-auth";
import { analyticsSigningKey } from "@/lib/site-analytics/identity";
import { rangeLabels } from "@/lib/site-analytics/range";
import { readSiteAnalytics } from "@/services/analytics/site-analytics.service";
import { TrafficChart } from "@/components/admin/analytics/TrafficChart";
import { formatMoney } from "@/lib/money";
import { Page, EmptyState } from "@/components/admin/ui/page";
import { Stat, StatGrid } from "@/components/admin/ui/stat";
import { SegmentLink } from "@/components/admin/ui/segmented";
import { Banner } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardHeaderRow, CardTitle } from "@/components/ui/card";
import { Table, TableBox, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

// The browser tab names the page, so several admin tabs can be told apart.
export const metadata = { title: "საიტის ანალიტიკა" };

export const dynamic = "force-dynamic";
const number = (value: number) => new Intl.NumberFormat("en-US").format(value);
const money = formatMoney;

function SimpleTable({ head, rows, empty, first = "max-w-[320px]" }: {
  head: string[];
  rows: { key: string; cells: React.ReactNode[] }[];
  empty: string;
  first?: string;
}) {
  if (!rows.length) return <CardContent><EmptyState>{empty}</EmptyState></CardContent>;
  return (
    <TableBox className="max-h-[480px] border-t border-zinc-200">
      <Table>
        <TableHeader>
          <TableRow>
            {head.map((h, i) => <TableHead key={h} numeric={i > 0} stickyLeft={i === 0}>{h}</TableHead>)}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.key}>
              {row.cells.map((cell, i) => (
                <TableCell key={i} numeric={i > 0} stickyLeft={i === 0} className={i === 0 ? `${first} truncate` : undefined}>
                  {cell}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableBox>
  );
}

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  await requireAdmin();
  const { range } = await searchParams;
  const report = await readSiteAnalytics(range);
  const activeRange = report.period.range;
  return (
    <Page
      title="საიტის ანალიტიკა"
      subtitle="საიტის ვიზიტები და მათგან მიღებული შეკვეთები. თარიღები თბილისის დროით."
      actions={
        <Button variant="outline" asChild>
          <a href={`/admin/analytics?range=${activeRange}`}><RefreshCw />განახლება</a>
        </Button>
      }
    >
      <nav aria-label="პერიოდი" className="flex flex-wrap items-center gap-0.5">
        {Object.entries(rangeLabels).map(([value, label]) => (
          <SegmentLink key={value} href={`/admin/analytics?range=${value}`} active={activeRange === value}>{label}</SegmentLink>
        ))}
      </nav>

      {!report.ready ? (
        <Banner tone="warning" title="ანალიტიკა ჯერ არ მუშაობს">
          საჭიროა ანალიტიკის მიგრაციის გაშვება ბაზაზე. თუ უკვე გაშვებულია, შეამოწმეთ ბაზასთან კავშირი.
        </Banner>
      ) : <>
        {!analyticsSigningKey() && (
          <Banner tone="warning">ვიზიტორების ხელმოწერილი cookie-სთვის დააყენეთ SITE_ANALYTICS_SECRET ან CRON_SECRET.</Banner>
        )}

        <StatGrid>
          <Stat label="უნიკალური ვიზიტორი" value={number(report.traffic.visitors)} hint="სხვადასხვა ბრაუზერი ამ პერიოდში" />
          <Stat label="სესია" value={number(report.traffic.sessions)} hint="ახალი სესია 30 წუთიანი უმოქმედობის შემდეგ" />
          <Stat label="გვერდის ნახვა" value={number(report.traffic.pageViews)} hint="საჯარო გვერდების ჩატვირთვები" />
          <Stat label="პროდუქტის ნახვა" value={number(report.traffic.productViews)} hint="პროდუქტის გვერდების ნახვები" />
        </StatGrid>

        <Card>
          <CardHeaderRow
            title="ვიზიტორები დღეების მიხედვით"
            actions={
              <div className="flex gap-4 text-caption text-zinc-500">
                <span><span className="mr-1 inline-block h-0.5 w-3 bg-zinc-900 align-middle" />უნიკალური ვიზიტორი</span>
                <span><span className="mr-1 inline-block h-0.5 w-3 bg-zinc-400 align-middle" />სესია</span>
              </div>
            }
          />
          <CardContent><TrafficChart data={report.daily} /></CardContent>
        </Card>

        <StatGrid>
          <Stat label="ლიდი საიტიდან" value={number(report.sales.leads)} hint="საიტის ფორმით გამოგზავნილი" />
          <Stat label="დადასტურებული შეკვეთა" value={number(report.sales.confirmed)} hint="ამ ლიდებიდან, მოგვიანებით გაუქმებულიც" />
          <Stat label="ლიდის კონვერსია" value={`${report.leadRate.toFixed(1)}%`} hint="სესიები ლიდით ÷ ყველა სესია" />
          <Stat label="შეკვეთის კონვერსია" value={`${report.confirmedRate.toFixed(1)}%`} hint="სესიები შეკვეთით ÷ ყველა სესია" />
          <Stat label="დადასტურებულის ღირებულება" value={money(report.sales.confirmedValue)} hint="დაბრუნებებამდე და გაუქმებამდე" />
          <Stat label="მიღებული თანხა" value={money(report.sales.collectedRevenue)} hint="მიტანილი და ჩარიცხული ამ ლიდებიდან" />
          <Stat label="საშუალო შეკვეთა" value={money(report.averageConfirmedOrder)} hint="მთლიანი შეკვეთის თანხა" />
          <Stat
            label="მიტანილი / გაუქმებული / დაბრუნებული"
            value={`${report.sales.delivered} / ${report.sales.cancelled} / ${report.sales.returned}`}
            hint="საიტის ლიდების ახლანდელი შედეგი"
          />
        </StatGrid>

        <div className="grid gap-5 lg:grid-cols-2">
          <Card>
            <CardHeaderRow title="ტრაფიკის წყაროები" description="საიდან მოვიდა თითო სესია. Meta-ს ბმული ყოველთვის ფასიანი რეკლამა არ არის." />
            <SimpleTable
              head={["წყარო", "სესია", "ვიზიტორი"]}
              empty="ამ პერიოდში ვიზიტი არ დაფიქსირდა."
              rows={report.sources.map((row) => ({ key: row.source, cells: [row.source, number(row.sessions), number(row.visitors)] }))}
            />
          </Card>
          <Card>
            <CardHeader><CardTitle>ყველაზე ნანახი გვერდები</CardTitle></CardHeader>
            <SimpleTable
              head={["გვერდი", "ნახვა", "ვიზიტორი"]}
              empty="გვერდის ნახვები ჯერ არ დაფიქსირებულა."
              rows={report.pages.map((row) => ({ key: row.path, cells: [decodeURIComponent(row.path), number(row.views), number(row.visitors)] }))}
            />
          </Card>
        </div>

        <Card>
          <CardHeader><CardTitle>პროდუქტები საიტის განაცხადებით</CardTitle></CardHeader>
          <SimpleTable
            head={["პროდუქტი", "ლიდი", "დადასტურდა", "ღირებულება"]}
            empty="ამ პერიოდში საიტიდან განაცხადი არ ყოფილა."
            rows={report.products.map((row, index) => ({
              key: `${row.title}-${index}`,
              cells: [row.title, number(row.leads), number(row.confirmed), money(row.value)],
            }))}
          />
        </Card>

        <p className="text-caption text-zinc-500">
          გაყიდვები ითვლება არჩეულ პერიოდში შემოსული ლიდებით; შედეგი შეიძლება მოგვიანებით შეიცვალოს. კონვერსია ითვლის მხოლოდ
          გაზომილ სესიებს, ამიტომ დაბლოკილი თრექინგის დროს ლიდი შეიძლება სესიას არ მიება. უნიკალური ვიზიტორი ბრაუზერია, არა
          ადამიანი. ადმინის სესიები და ცნობილი ბოტები არ ითვლება (ბოტების ფილტრი მიახლოებითია). წყაროების ვიზიტორები შეიძლება
          გადაიფაროს. ტრაფიკის მონაცემები ინახება 90 დღე.
        </p>
      </>}
    </Page>
  );
}
