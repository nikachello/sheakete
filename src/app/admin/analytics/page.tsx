import { RefreshCw } from "lucide-react";
import { pageAccess } from "@/lib/admin-auth";
import { analyticsSigningKey } from "@/lib/site-analytics/identity";
import { readSiteAnalytics } from "@/services/analytics/site-analytics.service";
import { TrafficChart } from "@/components/admin/analytics/TrafficChart";
import { formatMoney } from "@/lib/money";
import { Page, EmptyState } from "@/components/admin/ui/page";
import { Change, Stat, StatGrid } from "@/components/admin/ui/stat";
import { PeriodPicker } from "@/components/admin/finances/PeriodPicker";
import { formatDate } from "@/lib/format-date";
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

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<{ range?: string; from?: string; to?: string }> }) {
  await pageAccess("analytics");
  const report = await readSiteAnalytics(await searchParams);
  const { period } = report;
  const query = period.range ? `range=${period.range}` : `from=${period.from}&to=${period.to}`;
  const previous = report.ready ? report.previous : null;
  type Totals = NonNullable<typeof previous>;
  /** Change against the equally long stretch before, under a figure. */
  const vs = (pick: (t: Totals) => number) => {
    if (!report.ready || !previous) return null;
    const before = pick(previous);
    return (
      <div className="mt-0.5 text-caption text-zinc-500">
        <Change value={before > 0 ? ((pick(report) - before) / before) * 100 : null} /> წინა პერიოდთან
      </div>
    );
  };
  return (
    <Page
      title="საიტის ანალიტიკა"
      subtitle="საიტის ვიზიტები და მათგან მიღებული შეკვეთები. თარიღები თბილისის დროით."
      actions={<>
        <Button variant="outline" asChild>
          <a href={`/admin/analytics?${query}`}><RefreshCw />განახლება</a>
        </Button>
        <PeriodPicker
          key={query} path="/admin/analytics" today={period.today} oldest={period.oldest}
          range={{ preset: period.range, from: period.from, to: period.to }}
        />
      </>}
    >
      <p className="text-caption text-zinc-500">
        {period.from === period.to ? formatDate(period.start) : `${formatDate(period.start)} – ${formatDate(new Date(period.end.getTime() - 1))}`}
        {previous
          ? ` · შედარება: ${formatDate(period.compareStart)} – ${formatDate(new Date(period.compareEnd.getTime() - 1))}`
          : report.ready ? " · წინა პერიოდში მონაცემი არ არის, შესადარებელი არაფერია" : ""}
      </p>

      {!report.ready ? (
        <Banner tone="warning" title="ანალიტიკა ჯერ არ მუშაობს">
          საჭიროა ანალიტიკის მიგრაციის გაშვება ბაზაზე. თუ უკვე გაშვებულია, შეამოწმეთ ბაზასთან კავშირი.
        </Banner>
      ) : <>
        {!analyticsSigningKey() && (
          <Banner tone="warning">ვიზიტორების ხელმოწერილი cookie-სთვის დააყენეთ SITE_ANALYTICS_SECRET ან CRON_SECRET.</Banner>
        )}

        <StatGrid>
          <Stat label="უნიკალური ვიზიტორი" value={number(report.traffic.visitors)} hint="სხვადასხვა ბრაუზერი ამ პერიოდში">{vs((t) => t.traffic.visitors)}</Stat>
          <Stat label="სესია" value={number(report.traffic.sessions)} hint="ახალი სესია 30 წუთიანი უმოქმედობის შემდეგ">{vs((t) => t.traffic.sessions)}</Stat>
          <Stat label="გვერდის ნახვა" value={number(report.traffic.pageViews)} hint="საჯარო გვერდების ჩატვირთვები">{vs((t) => t.traffic.pageViews)}</Stat>
          <Stat label="პროდუქტის ნახვა" value={number(report.traffic.productViews)} hint="პროდუქტის გვერდების ნახვები">{vs((t) => t.traffic.productViews)}</Stat>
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
          <Stat label="ლიდი საიტიდან" value={number(report.sales.leads)} hint="საიტის ფორმით გამოგზავნილი">{vs((t) => t.sales.leads)}</Stat>
          <Stat label="დადასტურებული შეკვეთა" value={number(report.sales.confirmed)} hint="ამ ლიდებიდან, მოგვიანებით გაუქმებულიც">{vs((t) => t.sales.confirmed)}</Stat>
          <Stat label="ლიდის კონვერსია" value={`${report.leadRate.toFixed(1)}%`} hint="სესიები ლიდით ÷ ყველა სესია">{vs((t) => t.leadRate)}</Stat>
          <Stat label="შეკვეთის კონვერსია" value={`${report.confirmedRate.toFixed(1)}%`} hint="სესიები შეკვეთით ÷ ყველა სესია">{vs((t) => t.confirmedRate)}</Stat>
          <Stat label="დადასტურებულის ღირებულება" value={money(report.sales.confirmedValue)} hint="დაბრუნებებამდე და გაუქმებამდე">{vs((t) => t.sales.confirmedValue)}</Stat>
          <Stat label="მიღებული თანხა" value={money(report.sales.collectedRevenue)} hint="მიტანილი და ჩარიცხული ამ ლიდებიდან" />
          <Stat label="საშუალო შეკვეთა" value={money(report.averageConfirmedOrder)} hint="მთლიანი შეკვეთის თანხა">{vs((t) => t.averageConfirmedOrder)}</Stat>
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
