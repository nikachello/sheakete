import Link from "next/link";
import { requireAdmin } from "@/lib/admin-auth";
import { analyticsSigningKey } from "@/lib/site-analytics/identity";
import { rangeLabels } from "@/lib/site-analytics/range";
import { readSiteAnalytics } from "@/services/analytics/site-analytics.service";
import { TrafficChart } from "@/components/admin/analytics/TrafficChart";
import { formatMoney } from "@/lib/money";

export const dynamic = "force-dynamic";
const number = (value: number) => new Intl.NumberFormat("en-US").format(value);
const money = formatMoney;

function Metric({ label, value, note }: { label: string; value: string; note: string }) {
  return <div className="rounded-xl border border-zinc-200 bg-white p-4"><p className="text-sm text-zinc-500">{label}</p><p className="mt-2 text-2xl font-bold tracking-tight">{value}</p><p className="mt-2 text-xs leading-5 text-zinc-500">{note}</p></div>;
}

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  await requireAdmin();
  const { range } = await searchParams;
  const report = await readSiteAnalytics(range);
  const activeRange = report.period.range;
  return (
    <main className="mx-auto max-w-7xl space-y-6 pb-10 text-zinc-900">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div><h1 className="text-3xl font-bold tracking-tight">საიტის ანალიტიკა</h1><p className="mt-2 text-sm text-zinc-500">საიტის ვიზიტები და მათგან მიღებული შეკვეთები. ახლდება გვერდის განახლებისას. თარიღები თბილისის დროით.</p></div>
        <a href={`/admin/analytics?range=${activeRange}`} className="inline-flex min-h-11 items-center justify-center rounded-lg border bg-white px-4 text-sm font-medium">განახლება</a>
      </header>
      <nav aria-label="პერიოდი" className="flex flex-wrap gap-2">
        {Object.entries(rangeLabels).map(([value, label]) => <Link key={value} prefetch={false} href={`/admin/analytics?range=${value}`} aria-current={activeRange === value ? "page" : undefined} className={`rounded-full border px-4 py-2 text-sm ${activeRange === value ? "border-zinc-900 bg-zinc-900 text-white" : "bg-white"}`}>{label}</Link>)}
      </nav>
      {!report.ready ? <div role="status" className="rounded-xl border bg-white p-6"><h2 className="font-bold">ანალიტიკა ჯერ არ მუშაობს</h2><p className="mt-2 text-sm text-zinc-600">საჭიროა ანალიტიკის მიგრაციის გაშვება ბაზაზე. თუ უკვე გაშვებულია, შეამოწმეთ ბაზასთან კავშირი.</p></div> : <>
        {!analyticsSigningKey() && <p className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm">ვიზიტორების ხელმოწერილი cookie-სთვის დააყენეთ SITE_ANALYTICS_SECRET ან CRON_SECRET.</p>}
        <section aria-label="საიტის ტრაფიკი" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Metric label="უნიკალური ვიზიტორი" value={number(report.traffic.visitors)} note="სხვადასხვა ბრაუზერი ამ პერიოდში." />
          <Metric label="სესია" value={number(report.traffic.sessions)} note="ახალი სესია იწყება 30 წუთიანი უმოქმედობის შემდეგ." />
          <Metric label="გვერდის ნახვა" value={number(report.traffic.pageViews)} note="საჯარო გვერდების ჩატვირთვები და გადასვლები." />
          <Metric label="პროდუქტის ნახვა" value={number(report.traffic.productViews)} note="პროდუქტის გვერდების ნახვები." />
        </section>
        <section className="rounded-xl border bg-white p-4"><h2 className="mb-4 font-bold">ვიზიტორები დღეების მიხედვით</h2><TrafficChart data={report.daily} /></section>
        <section aria-label="საიტის შეკვეთების ძაბრი" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Metric label="ლიდი საიტიდან" value={number(report.sales.leads)} note="საიტის ფორმით გამოგზავნილი განაცხადები ამ პერიოდში." />
          <Metric label="დადასტურებული შეკვეთა" value={number(report.sales.confirmed)} note="ამ პერიოდის ლიდები, რომლებიც შეკვეთად იქცა (მოგვიანებით გაუქმებულიც)." />
          <Metric label="ლიდის კონვერსია" value={`${report.leadRate.toFixed(1)}%`} note="სესიები ლიდით ÷ ყველა სესია." />
          <Metric label="შეკვეთის კონვერსია" value={`${report.confirmedRate.toFixed(1)}%`} note="სესიები დადასტურებული შეკვეთით ÷ ყველა სესია." />
          <Metric label="დადასტურებულის ღირებულება" value={money(report.sales.confirmedValue)} note="დადასტურებული შეკვეთების ჯამი, დაბრუნებებამდე და გაუქმებამდე." />
          <Metric label="მიღებული თანხა" value={money(report.sales.collectedRevenue)} note="მიტანილი და აღებული/ჩარიცხული შეკვეთების თანხა ამ ლიდებიდან." />
          <Metric label="საშუალო შეკვეთა" value={money(report.averageConfirmedOrder)} note="მთლიანი შეკვეთის თანხა, არა ერთეულის ფასი ან მოგება." />
          <Metric label="მიტანილი / გაუქმებული / დაბრუნებული" value={`${report.sales.delivered} / ${report.sales.cancelled} / ${report.sales.returned}`} note="ამ პერიოდის საიტის ლიდების ახლანდელი შედეგი." />
        </section>
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="rounded-xl border bg-white p-4"><h2 className="mb-3 font-bold">ტრაფიკის წყაროები</h2><p className="mb-3 text-xs text-zinc-500">საიდან მოვიდა თითო სესია. Meta-ს ბმული ყოველთვის ფასიანი რეკლამა არ არის.</p>
            {report.sources.length ? <table className="w-full text-left text-sm"><thead><tr className="border-b"><th className="py-2">წყარო</th><th>სესია</th><th>ვიზიტორი</th></tr></thead><tbody>{report.sources.map((row) => <tr key={row.source} className="border-b"><td className="break-all py-3">{row.source}</td><td>{number(row.sessions)}</td><td>{number(row.visitors)}</td></tr>)}</tbody></table> : <p className="text-sm text-zinc-500">ამ პერიოდში ვიზიტი არ დაფიქსირდა.</p>}
          </section>
          <section className="overflow-x-auto rounded-xl border bg-white p-4"><h2 className="mb-3 font-bold">ყველაზე ნანახი გვერდები</h2>
            {report.pages.length ? <table className="w-full text-left text-sm"><thead><tr className="border-b"><th className="py-2">გვერდი</th><th>ნახვა</th><th>ვიზიტორი</th></tr></thead><tbody>{report.pages.map((row) => <tr key={row.path} className="border-b"><td className="max-w-xs break-all py-3 pr-3">{decodeURIComponent(row.path)}</td><td>{number(row.views)}</td><td>{number(row.visitors)}</td></tr>)}</tbody></table> : <p className="text-sm text-zinc-500">გვერდის ნახვები ჯერ არ დაფიქსირებულა.</p>}
          </section>
        </div>
        <section className="overflow-x-auto rounded-xl border bg-white p-4"><h2 className="mb-3 font-bold">პროდუქტები საიტის განაცხადებით</h2>
          {report.products.length ? <table className="w-full min-w-[500px] text-left text-sm"><thead><tr className="border-b"><th className="py-2">პროდუქტი</th><th>ლიდი</th><th>დადასტურდა</th><th>ღირებულება</th></tr></thead><tbody>{report.products.map((row, index) => <tr key={`${row.title}-${index}`} className="border-b"><td className="py-3 pr-3">{row.title}</td><td>{number(row.leads)}</td><td>{number(row.confirmed)}</td><td>{money(row.value)}</td></tr>)}</tbody></table> : <p className="text-sm text-zinc-500">ამ პერიოდში საიტიდან განაცხადი არ ყოფილა.</p>}
        </section>
        <p className="text-xs leading-6 text-zinc-500">გაყიდვები ითვლება არჩეულ პერიოდში შემოსული ლიდებით; შედეგი შეიძლება მოგვიანებით შეიცვალოს. კონვერსია ითვლის მხოლოდ გაზომილ სესიებს, ამიტომ დაბლოკილი თრექინგის დროს ლიდი შეიძლება სესიას არ მიება. უნიკალური ვიზიტორი ბრაუზერია, არა ადამიანი. ადმინის სესიები და ცნობილი ბოტები არ ითვლება (ბოტების ფილტრი მიახლოებითია). წყაროების ვიზიტორები შეიძლება გადაიფაროს. ტრაფიკის მონაცემები ინახება 90 დღე.</p>
      </>}
    </main>
  );
}
