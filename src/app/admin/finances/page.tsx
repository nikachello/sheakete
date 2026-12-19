import Link from "next/link";
import { pageAccess } from "@/lib/admin-auth";
import { getFinanceReport } from "@/services/financial/finance-report.service";
import { getSettings } from "@/services/settings/settings.service";
import { SegmentLink } from "@/components/admin/ui/segmented";
import { PeriodPicker } from "@/components/admin/finances/PeriodPicker";
import { PRESET_LABELS, resolvePeriod } from "@/lib/periods";
import { dayInZone } from "@/lib/ad-spend";
import { monthKey, monthName } from "@/lib/months";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { MonthlyTrend } from "@/components/admin/finances/MonthlyTrend";
import { UnitEconomicsSection } from "@/components/admin/finances/UnitEconomics";
import { ProductProfitTable } from "@/components/admin/finances/PerOrderProfit";
import { perProductBreakdown } from "@/lib/unit-economics";
import { formatMoney } from "@/lib/money";
import { courierDebtLabel } from "@/lib/courier-account";
import { Page } from "@/components/admin/ui/page";
import { Stat, StatGrid, Change } from "@/components/admin/ui/stat";
import { Banner } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBox, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

// The browser tab names the page, so several admin tabs can be told apart.
export const metadata = { title: "ფინანსები" };

export const dynamic = "force-dynamic";

const money = formatMoney;
const pct = (n: number | null) => (n == null ? "—" : `${n.toFixed(1)}%`);
const change = (cur: number, prev: number) => (prev === 0 ? null : ((cur - prev) / Math.abs(prev)) * 100);

/** The comparison period with every number zeroed, for when there is nothing to compare with. */
function blankPeriod<T extends object>(period: T): T {
  return Object.fromEntries(Object.entries(period).map(([k, v]) => [k, typeof v === "number" ? 0 : v])) as T;
}

function Delta({ cur, prev, inverse = false }: { cur: number; prev: number; inverse?: boolean }) {
  return <Change value={change(cur, prev)} inverse={inverse} />;
}

/** One row of the profit statement: this period, and the comparison when it's comparable. */
function Line({ label, cur, prev, sign = 1, strong = false, note }: {
  label: React.ReactNode; cur: number; prev: number | null; sign?: 1 | -1; strong?: boolean; note?: string;
}) {
  const fmt = (n: number) => (sign < 0 && n !== 0 ? `−${money(n)}` : money(n));
  const td = cn("py-1.5", strong && "border-t border-zinc-200 font-bold");
  return (
    <tr>
      <td className={cn(td, "pr-3")}>{label}{note && <span className="text-caption text-zinc-500"> {note}</span>}</td>
      <td className={cn(td, "pr-3 text-right", sign < 0 && "text-zinc-600")}>{fmt(cur)}</td>
      <td className={cn(td, "text-right text-zinc-500")}>{prev == null ? "—" : fmt(prev)}</td>
    </tr>
  );
}

/** A label / amount row in the money position list. */
function Row({ label, value, hint, href, negative, strong, big }: {
  label: string; value: string; hint?: string; href?: string; negative?: boolean; strong?: boolean; big?: boolean;
}) {
  const td = cn("py-1.5", strong && "border-t border-zinc-200 font-bold", big && "border-t-2 border-zinc-300 py-2 text-heading font-bold");
  return (
    <tr>
      <td className={cn(td, "pr-3")}>
        {href ? <Link href={href} className="hover:underline">{label}</Link> : label}
        {hint && <span className="text-caption text-zinc-500"> ({hint})</span>}
      </td>
      <td className={cn(td, "text-right", negative && "text-red-700")}>{value}</td>
    </tr>
  );
}

function Figure({ label, value, hint, muted }: { label: string; value: string; hint?: React.ReactNode; muted?: boolean }) {
  return (
    <div className={cn("rounded-lg border border-zinc-200 px-3 py-2.5", muted && "bg-zinc-50")}>
      <div className="text-zinc-500">{label}</div>
      <div className="mt-1 text-stat font-bold tabular-nums">{value}</div>
      {hint && <div className="mt-0.5 text-caption text-zinc-500">{hint}</div>}
    </div>
  );
}

const TABS = [
  { id: "overview", label: "მიმოხილვა" },
  { id: "money", label: "ფული" },
  { id: "products", label: "პროდუქტები და რეკლამა" },
] as const;
type TabId = (typeof TABS)[number]["id"];

export default async function FinancesPage({ searchParams }: {
  searchParams: Promise<{ month?: string; range?: string; from?: string; to?: string; tab?: string }>;
}) {
  await pageAccess("finances");
  const now = new Date();
  const { timeZone } = await getSettings();
  const params = await searchParams;
  const tab: TabId = TABS.find((t) => t.id === params.tab)?.id ?? "overview";
  const r = await getFinanceReport(resolvePeriod(params, now, timeZone), now);
  const { current: c, position: pos, expected: exp, selected, comparison, comparable, projection, acquisition: acq, cash, range } = r;
  // Before the first order there is nothing to compare with: show "—", not zeros.
  const p = comparable ? r.previous : blankPeriod(r.previous);
  const partial = selected.partial;
  const day = (d: Date) => d.toLocaleDateString("ka-GE", { timeZone: r.timeZone, day: "numeric", month: "short" });
  const span = (from: Date, to: Date) => {
    const last = new Date(to.getTime() - 1);
    return day(from) === day(last) ? day(from) : `${day(from)} – ${day(last)}`;
  };
  // In a running month expenses are booked per month, so only order results compare fairly.
  // A date range takes its days' share of the expenses on both sides, so everything compares.
  const expensesCompare = comparable && (range != null || !partial);
  const cmp = (n: number) => (expensesCompare ? n : null);
  const prevOf = (n: number) => (comparable ? n : null);
  const rangeLabel = range?.preset ? PRESET_LABELS[range.preset] : span(selected.start, selected.end);
  const periodLabel = range ? rangeLabel : partial ? "თვე დღემდე" : monthName(selected.year, selected.month);
  const nothingToCompare = range ? "შესადარებელი პერიოდი არ არის" : "შესადარებელი თვე არ არის";

  // Units the customers kept: one order can hold several.
  const units = c.products.reduce((sum, x) => sum + x.units, 0);
  const prevUnits = p.products.reduce((sum, x) => sum + x.units, 0);
  // Ad spend is known per product only when Meta is synced.
  const perProduct = perProductBreakdown(r.products, r.ads.synced);
  // The period as it goes into links, so switching a tab keeps it.
  const periodQuery = range
    ? range.preset ? `range=${range.preset}` : `from=${range.from}&to=${range.to}`
    : params.month ? `month=${monthKey(selected)}` : "";

  return (
    <Page
      title="ფინანსები"
      subtitle={range
        ? <>{range.preset && <>{rangeLabel}: </>}{span(selected.start, selected.end)}{comparable && <>, შედარება: {span(comparison.start, comparison.end)}</>}</>
        : partial
        ? <>{day(selected.start)} – {day(new Date(selected.end.getTime() - 1))} (მიმდინარე){comparable && <>, შედარება: {day(comparison.start)} – {day(new Date(comparison.end.getTime() - 1))}</>}</>
        : <>{monthName(selected.year, selected.month)}{comparable && <>, შედარება: {monthName(comparison.year, comparison.month)}</>}</>}
      actions={<>
        {!range && <Button variant="outline" asChild>
          <a
            href={`/admin/finances/export?month=${monthKey(selected)}`}
            title="თვის ყველა ფულადი მოძრაობა ბუღალტრისთვის: ბანკი, დამფუძნებლის გადახდები, გაყიდვები"
          >
            ექსპორტი (CSV)
          </a>
        </Button>}
        {!range && <Button variant="outline" asChild>
          <a
            href={`/admin/finances/export?month=${monthKey(selected)}&format=xlsx`}
            title="ერთი Excel ფაილი თვეზე: შეჯამება, ფულის მოძრაობა, შეკვეთები, კურიერის ჩარიცხვები, ხარჯები, მარაგი"
          >
            ბუღალტრის ფაილი (Excel)
          </a>
        </Button>}
        <PeriodPicker
          key={range ? range.preset ?? `${range.from}:${range.to}` : monthKey(selected)}
          months={r.months} selected={selected} range={range} today={dayInZone(now, timeZone)}
          keep={tab === "overview" ? undefined : `tab=${tab}`}
        />
      </>}
    >
      <nav aria-label="ფინანსების განყოფილება" className="flex flex-wrap items-center gap-0.5">
        {TABS.map((t) => (
          <SegmentLink key={t.id} href={`/admin/finances?${[t.id !== "overview" && `tab=${t.id}`, periodQuery].filter(Boolean).join("&")}`} active={tab === t.id}>
            {t.label}
          </SegmentLink>
        ))}
      </nav>

      {tab === "overview" && <>
      {/* Headline */}
      <StatGrid columns={5}>
        <Stat label="შემოსავალი (მიტანილი)" value={money(c.totalRevenue)} hint={comparable ? <Delta cur={c.totalRevenue} prev={p.totalRevenue} /> : nothingToCompare} />
        <Stat label="მოგება რეკლამამდე და ხარჯებამდე" value={money(c.grossProfit)} hint={comparable ? <Delta cur={c.grossProfit} prev={p.grossProfit} /> : nothingToCompare} />
        <Stat label="წმინდა მოგება" value={money(c.netProfit)} tone={c.netProfit < 0 ? "critical" : "default"}
          hint={expensesCompare ? <Delta cur={c.netProfit} prev={p.netProfit} /> : partial && !range ? "თვე ჯერ არ დასრულებულა" : nothingToCompare} />
        <Stat label="მიტანილი შეკვეთები" value={String(c.orderCount)}
          hint={<>{comparable && <><Delta cur={c.orderCount} prev={p.orderCount} /> · </>}საშუალო შეკვეთა {money(c.averageOrderValue)}</>} />
        <Stat label="გაყიდული ერთეული" value={String(units)}
          hint={<>{comparable && <><Delta cur={units} prev={prevUnits} /> · </>}{c.orderCount > 0 ? `საშუალოდ ${(units / c.orderCount).toFixed(1)} ერთეული შეკვეთაზე` : "მიტანილი შეკვეთა არ არის"}</>} />
      </StatGrid>

      {projection && (
        <Banner tone="info" title="ამ ტემპით თვის ბოლოს დაახლოებით">
          შემოსავალი <b>{money(projection.revenue)}</b>, მოგება რეკლამამდე <b>{money(projection.grossProfit)}</b>,
          წმინდა მოგება <b>{money(projection.netProfit)}</b>, ~{projection.orderCount} მიტანილი შეკვეთა.{" "}
          <span className="text-zinc-500">უბრალო პროგნოზია: თვის დარჩენილ დღეებს იგივე ტემპით ითვლის. ჩანს მხოლოდ მაშინ, როცა თვეში მინიმუმ 14 დღეს იყო მიტანა.</span>
        </Banner>
      )}

      {/* Cash-on-delivery health */}
      <StatGrid>
        <Stat label="მიტანის მაჩვენებელი" value={pct(c.deliveryRate)}
          hint={<>
            {c.refusedCount} უარი · {c.returnedCount} დაბრუნება
            {p.deliveryRate != null && c.deliveryRate != null && <> · იყო {p.deliveryRate.toFixed(1)}%</>}
          </>} />
        <Stat label="რეკლამა 1 მიტანილ შეკვეთაზე" value={c.adCostPerDelivered == null ? "—" : money(c.adCostPerDelivered)}
          hint={partial && !range
            ? "მარკეტინგი თვის მიხედვით"
            : comparable && c.adCostPerDelivered != null && p.adCostPerDelivered != null
              ? <Delta cur={c.adCostPerDelivered} prev={p.adCostPerDelivered} inverse />
              : undefined} />
        <Stat label="წმინდა მოგება 1 მიტანილზე" value={c.netProfitPerDelivered == null ? "—" : money(c.netProfitPerDelivered)}
          hint="ყველა ხარჯის შემდეგ" />
        <Stat label="ROAS (შემოსავალი / მთელი მარკეტინგი)" value={c.marketingExpenses > 0 ? `${c.roas.toFixed(2)}x` : "—"}
          hint={<>
            ზღვარი {c.breakEvenRoas == null ? "—" : `${c.breakEvenRoas.toFixed(2)}x`}
            {c.profitPerAdLari != null && <> · 1₾ რეკლამაზე {c.profitPerAdLari.toFixed(2)}₾ მოგება</>}
          </>} />
      </StatGrid>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Profit statement */}
        <Card>
          <CardHeader><CardTitle>მოგება-ზარალი</CardTitle></CardHeader>
          <CardContent>
            <table className="w-full text-body tabular-nums">
              <thead className="text-caption text-zinc-500">
                <tr><th /><th className="pr-3 text-right font-normal">ახლა</th><th className="text-right font-normal">შედარება</th></tr>
              </thead>
              <tbody>
                <Line label="შემოსავალი" cur={c.totalRevenue} prev={prevOf(p.totalRevenue)} />
                <Line label="პროდუქტის თვითღირებულება" cur={c.productCosts} prev={prevOf(p.productCosts)} sign={-1} />
                <Line label="კურიერის საფასური" cur={c.deliveryCosts} prev={prevOf(p.deliveryCosts)} sign={-1} />
                {(c.extraCosts > 0 || p.extraCosts > 0) && (
                  <Line label="დამატებითი ხარჯები შეკვეთებზე" cur={c.extraCosts} prev={prevOf(p.extraCosts)} sign={-1} />
                )}
                <Line label="დაბრუნებული ამანათები" note={`(${c.failedDeliveryCount})`} cur={c.failedDeliveryCosts} prev={prevOf(p.failedDeliveryCosts)} sign={-1} />
                <Line label="მოგება რეკლამამდე" cur={c.grossProfit} prev={prevOf(p.grossProfit)} strong />
                <Line label="მარკეტინგი" cur={c.marketingExpenses} prev={cmp(p.marketingExpenses)} sign={-1} />
                <Line label="საოპერაციო ხარჯები" cur={c.operatingExpenses} prev={cmp(p.operatingExpenses)} sign={-1} />
                {c.turnoverTaxRate > 0 && (
                  <Line label={`ბრუნვის გადასახადი (${c.turnoverTaxRate}%)`} cur={c.turnoverTax} prev={prevOf(p.turnoverTax)} sign={-1} />
                )}
                <Line label="წმინდა მოგება" cur={c.netProfit} prev={cmp(p.netProfit)} strong />
              </tbody>
            </table>
            <p className="mt-3 text-caption text-zinc-500">
              მარჟა: {pct(c.totalRevenue > 0 ? c.grossMargin : null)} რეკლამამდე, {pct(c.totalRevenue > 0 ? c.netMargin : null)} წმინდა.
              {range
                ? ` ხარჯები თვეზეა აღრიცხული: აქ შედის არჩეული დღეების წილი (მაგ. 30-დღიანი თვის 10 დღე = ხარჯის მესამედი)${r.ads.synced ? ", რეკლამა კი Meta-ს ზუსტად ამ დღეების ხარჯია" : ""}.`
                : partial && " ხარჯები თვეზეა აღრიცხული, ამიტომ მიმდინარე თვეში მათი შედარება არ ჩანს."}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>თვეების მიხედვით</CardTitle></CardHeader>
          <CardContent>
            <MonthlyTrend rows={[...r.history].reverse()} />
          </CardContent>
        </Card>
      </div>

      {/* History */}
      <Card>
        <TableBox className="max-h-[calc(100dvh-8rem)] border-t border-zinc-200">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead stickyLeft>თვე</TableHead>
                <TableHead numeric>შემოსავალი</TableHead>
                <TableHead numeric>მოგება რეკლამამდე</TableHead>
                <TableHead numeric>მარკეტინგი</TableHead>
                <TableHead numeric>წმინდა მოგება</TableHead>
                <TableHead numeric>მიტანილი</TableHead>
                <TableHead numeric>მიტანის %</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {r.history.map((h) => (
                <TableRow key={`${h.year}-${h.month}`}>
                  <TableCell stickyLeft>
                    <Link href={`/admin/finances?month=${monthKey(h)}`} className="hover:underline">
                      {monthName(h.year, h.month)}
                    </Link>
                    {h.partial && <span className="text-caption text-zinc-500"> (მიმდინარე)</span>}
                  </TableCell>
                  <TableCell numeric>{money(h.revenue)}</TableCell>
                  <TableCell numeric>{money(h.grossProfit)}</TableCell>
                  <TableCell numeric className="text-zinc-600">{money(h.marketing)}</TableCell>
                  <TableCell numeric className={cn("font-bold", h.netProfit < 0 && "text-red-700")}>{money(h.netProfit)}</TableCell>
                  <TableCell numeric>{h.delivered}</TableCell>
                  <TableCell numeric>{pct(h.deliveryRate)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableBox>
      </Card>
      </>}

      {tab === "money" && <>
      <div className="space-y-2">
        <StatGrid columns={2}>
          <Stat label="თავისუფალი თანხა" value={money(cash.freeCash)} tone={cash.freeCash < 0 ? "critical" : "default"}
            hint={cash.runwayDays == null ? "ხარჯი ამ პერიოდში არ არის" : `ჰყოფნის ~${Math.floor(cash.runwayDays)} დღე რეკლამასა და ხარჯებს`} />
          <Stat label="შემდეგი შესყიდვა" value={cash.reorderCost == null ? "—" : money(cash.reorderCost)}
            hint={
              cash.verdict === "now" ? <Badge tone="success">ახლავე შეგიძლიათ</Badge>
              : cash.verdict === "after-couriers" ? <Badge tone="warning">კურიერის ჩარიცხვის შემდეგ</Badge>
              : cash.verdict === "short" ? <Badge tone="critical">აკლია {money(cash.shortfall)}</Badge>
              : "შესყიდვა ჯერ არ ყოფილა"
            } />
        </StatGrid>
        <p className="text-caption text-zinc-500">
          თავისუფალი თანხა = ბანკი − მომწოდებლის ვალი − გადასახადი (დამფუძნებლის ვალი არ ითვლება). შემდეგი შესყიდვა = ბოლო შესყიდვის ჯამი.
          „კურიერის ჩარიცხვის შემდეგ“ ითვლის მოსალოდნელ {money(exp.fromCouriers)}-ს.
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Where the money is */}
        <Card>
          <CardHeader><CardTitle>სად არის ფული (ახლა)</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <table className="w-full text-body tabular-nums">
              <tbody>
                <Row label="ბანკი" value={money(pos.bank)} />
                {pos.couriers >= 0 && <Row label="კურიერები გვმართებენ" href="/admin/remittances" value={money(pos.couriers)} />}
                <Row label="მარაგი საწყობში" href="/admin/stocks" hint="თვითღირ." value={money(pos.stock)} />
                <Row label="ამანათები კურიერთან" hint="თვითღირ." value={money(pos.withCouriers)} />
                {pos.purchasesOnTheWay > 0 && (
                  <Row label="გადახდილი, გზაში მყოფი შესყიდვები" href="/admin/purchases" value={money(pos.purchasesOnTheWay)} />
                )}
                <Row label="გვაქვს" value={money(pos.assets)} strong />

                {pos.founderLoan > 0 && <Row label="დამფუძნებლის ვალი" href="/admin/expenses" value={`−${money(pos.founderLoan)}`} negative />}
                {pos.owedToSuppliers > 0 && <Row label="მომწოდებლებს ვმართებთ" href="/admin/purchases" value={`−${money(pos.owedToSuppliers)}`} negative />}
                {pos.couriers < 0 && <Row label={courierDebtLabel(pos.couriers, true)} href="/admin/remittances" value={`−${money(-pos.couriers)}`} negative />}
                {pos.taxOwed != null && pos.taxOwed > 0 && (
                  <Row label="გადასახდელი ბრუნვის გადასახადი" hint="შეფასება" value={`−${money(pos.taxOwed)}`} negative />
                )}
                <Row label="გვმართებს" value={pos.liabilities > 0 ? `−${money(pos.liabilities)}` : money(0)} strong />
                <Row label="ბიზნესის ღირებულება" value={money(pos.netWorth)} negative={pos.netWorth < 0} big />
              </tbody>
            </table>
            {pos.reconciled ? (
              <Badge tone="success">ბანკის ჩანაწერები შეთანხმებულია</Badge>
            ) : (
              <Banner tone="critical">
                ბანკის ჩანაწერებში სხვაობაა ({money(pos.reconciliationGap)}): რომელიმე ჩანაწერი აკლია ან ზედმეტია.
              </Banner>
            )}
            {pos.taxOwed != null && (
              <p className="text-caption text-zinc-500">
                გადასახადი = ყველა მიტანილი შეკვეთის შემოსავალი × ახლანდელი განაკვეთი − გადახდილი (TAX ხარჯები).
              </p>
            )}
          </CardContent>
        </Card>

        {/* Money put into stock */}
        <Card>
          <CardHeader>
            <CardTitle>
              <Link href="/admin/purchases" className="hover:underline">საქონელზე დახარჯული</Link>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3 sm:grid-cols-2">
              <Figure
                label={range ? rangeLabel : partial ? "ამ თვეში დღემდე" : monthName(selected.year, selected.month)}
                value={money(r.stockSpend.period)}
                hint={r.stockSpend.periodByFounder > 0 ? `მათ შორის პირადად: ${money(r.stockSpend.periodByFounder)}` : undefined}
              />
              <Figure
                label="სულ, დასაწყისიდან"
                value={money(r.stockSpend.allTime)}
                hint={r.stockSpend.allTimeByFounder > 0 ? `მათ შორის პირადად: ${money(r.stockSpend.allTimeByFounder)}` : undefined}
              />
            </div>
            <p className="mt-3 text-caption text-zinc-500">
              შესყიდვებზე გადახდილი თანხა (საქონელი, კარგო, განბაჟება) გადახდის თარიღით. ეს ხარჯი არ არის: მოგებაში
              თვითღირებულებად შედის, როცა ერთეული იყიდება; გაუყიდავი ნაწილი „მარაგში“ ჩანს.
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Money still to come (forecast, not counted in net worth) */}
      <Card>
        <CardHeader><CardTitle>მოსალოდნელი შემოსავალი</CardTitle></CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-3">
            <Figure
              label={`გზაშია (${exp.onTheWay.count} ამანათი)`}
              value={money(exp.onTheWay.net)}
              hint={<>ასაღები {money(exp.onTheWay.cash)} − კურიერის საფასური {money(exp.onTheWay.courierFees)}</>}
            />
            <Figure label={`გასაგზავნი (${exp.toShip.count} შეკვეთა)`} value={money(exp.toShip.value)} hint="დადასტურებული, ჯერ არ გაგზავნილა" />
            <Figure
              label="სულ მოსალოდნელი კურიერებისგან"
              value={money(exp.fromCouriers)}
              hint={pos.couriers >= 0
                ? <>ახლა გვმართებენ {money(pos.couriers)} + გზაში {money(exp.onTheWay.net)}</>
                : <>გზაში {money(exp.onTheWay.net)} − ახლა ჩვენ ვმართებთ {money(-pos.couriers)}</>}
              muted
            />
          </div>
          <p className="mt-3 text-caption text-zinc-500">
            პროგნოზია: თუ ყველა ამანათი ჩაბარდა. „სად არის ფული“-ში არ ითვლება, სანამ შეკვეთა არ მიიტანება.
          </p>
        </CardContent>
      </Card>
      </>}

      {tab === "products" && <>
      {/* Where leads cost money */}
      <StatGrid columns={2}>
          <Stat label="რეკლამა 1 ლიდზე" value={acq.costPerLead == null ? "—" : money(acq.costPerLead)}
            hint={`${acq.leads} ლიდი ამ პერიოდში`} />
          <Stat label="რეკლამა 1 დადასტურებულზე" value={acq.costPerConfirmed == null ? "—" : money(acq.costPerConfirmed)}
            hint={`${acq.confirmed} დადასტურდა${acq.leads > 0 ? ` (${((acq.confirmed / acq.leads) * 100).toFixed(0)}%)` : ""}`} />
      </StatGrid>

      {/* What one order earns, what refusals cost, and how far ads can go */}
      <UnitEconomicsSection unit={r.unit} products={perProduct} current={c} costPerLead={acq.costPerLead} position={pos} expected={exp} />

      <ProductProfitTable products={perProduct} period={periodLabel} />

      {/* Products */}
      <Card>
        <CardHeader><CardTitle>პროდუქტები ({periodLabel})</CardTitle></CardHeader>
        {r.products.length === 0 ? (
          <CardContent>
            <p className="text-zinc-500">ამ პერიოდში მიტანილი ან დაბრუნებული შეკვეთა არ არის.</p>
          </CardContent>
        ) : (
          <TableBox className="max-h-[calc(100dvh-8rem)] border-t border-zinc-200">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead stickyLeft>პროდუქტი</TableHead>
                  <TableHead numeric>მიტანილი</TableHead>
                  <TableHead numeric>გაყიდული ერთ.</TableHead>
                  <TableHead numeric>დაბრუნ.</TableHead>
                  <TableHead numeric>შემოსავალი</TableHead>
                  <TableHead numeric>თვითღირ.</TableHead>
                  <TableHead numeric>კურიერი</TableHead>
                  <TableHead numeric>დაბრუნებების ხარჯი</TableHead>
                  <TableHead numeric>მოგება რეკლამამდე</TableHead>
                  {r.ads.synced && <TableHead numeric>რეკლამა (Meta)</TableHead>}
                  {r.ads.synced && <TableHead numeric>მოგება რეკლამის შემდეგ</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {r.products.map((x) => (
                  <TableRow key={x.productId ?? x.title}>
                    <TableCell stickyLeft className="max-w-[260px] truncate">{x.title}</TableCell>
                    <TableCell numeric>{x.delivered}</TableCell>
                    <TableCell numeric>{x.units}</TableCell>
                    <TableCell numeric>{x.failed || "—"}</TableCell>
                    <TableCell numeric>{money(x.revenue)}</TableCell>
                    <TableCell numeric className="text-zinc-600">{money(x.productCost)}</TableCell>
                    <TableCell numeric className="text-zinc-600">{money(x.deliveryCosts)}</TableCell>
                    <TableCell numeric className="text-zinc-600">{x.failedCosts ? money(x.failedCosts) : "—"}</TableCell>
                    <TableCell numeric className={cn(x.profit < 0 && "text-red-700")}>
                      {money(x.profit)}
                      {x.delivered > 0 && <span className="block text-caption text-zinc-500">{money(x.profit / x.delivered)} / შეკვ.</span>}
                    </TableCell>
                    {r.ads.synced && (
                      <TableCell numeric className="text-zinc-600">
                        {x.adSpend ? money(x.adSpend) : "—"}
                        {x.roas != null && <span className="block text-caption text-zinc-500">ROAS {x.roas.toFixed(2)}x</span>}
                      </TableCell>
                    )}
                    {r.ads.synced && (
                      <TableCell numeric className={cn("font-bold", x.profitAfterAds < 0 && "text-red-700")}>
                        {money(x.profitAfterAds)}
                        {x.delivered > 0 && <span className="block text-caption font-normal text-zinc-500">{money(x.profitAfterAds / x.delivered)} / შეკვ.</span>}
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableBox>
        )}
        {(!r.ads.synced || r.ads.unassigned > 0) && (
          <div className="border-t border-zinc-200 px-4 py-3">
            {!r.ads.synced ? (
              <p className="text-caption text-zinc-500">
                რეკლამა პროდუქტებზე ნაწილდება Meta-ს ჩართვის შემდეგ (<Link href="/admin/settings?tab=ads" className="underline">პარამეტრები</Link>).
              </p>
            ) : (
              <p className="text-caption text-amber-700">
                {money(r.ads.unassigned)} რეკლამა კამპანიებზეა, რომლებიც პროდუქტზე არ არის მიბმული.{" "}
                <Link href="/admin/settings?tab=ads" className="underline">მიაბით პარამეტრებში</Link>
              </p>
            )}
          </div>
        )}
      </Card>
      </>}
    </Page>
  );
}
