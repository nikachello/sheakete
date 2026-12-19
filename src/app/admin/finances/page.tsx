import Link from "next/link";
import { requireAdmin } from "@/lib/admin-auth";
import { getFinanceReport, parseYearMonth } from "@/services/financial/finance-report.service";
import { MonthPicker } from "@/components/admin/finances/MonthPicker";
import { monthKey, monthName } from "@/lib/months";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { MonthlyTrend } from "@/components/admin/finances/MonthlyTrend";
import { formatMoney } from "@/lib/money";

export const dynamic = "force-dynamic";

const money = formatMoney;
const pct = (n: number | null) => (n == null ? "—" : `${n.toFixed(1)}%`);
const change = (cur: number, prev: number) => (prev === 0 ? null : ((cur - prev) / Math.abs(prev)) * 100);

/** The comparison period with every number zeroed, for when there is nothing to compare with. */
function blankPeriod<T extends object>(period: T): T {
  return Object.fromEntries(Object.entries(period).map(([k, v]) => [k, typeof v === "number" ? 0 : v])) as T;
}

function Delta({ cur, prev, inverse = false }: { cur: number; prev: number; inverse?: boolean }) {
  const c = change(cur, prev);
  if (c == null || !Number.isFinite(c)) return <span className="text-xs text-zinc-400">—</span>;
  const good = inverse ? c < 0 : c > 0;
  return (
    <span className={`text-xs ${Math.abs(c) < 0.05 ? "text-zinc-500" : good ? "text-green-600" : "text-red-600"}`}>
      {c > 0 ? "▲" : c < 0 ? "▼" : ""} {Math.abs(c).toFixed(1)}%
    </span>
  );
}

function Kpi({ title, value, hint, children }: { title: string; value: string; hint?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <Card>
      <CardContent className="pt-5">
        <div className="text-sm text-zinc-500">{title}</div>
        <div className="text-2xl font-bold mt-1">{value}</div>
        <div className="mt-1 flex items-center gap-2 text-xs text-zinc-500">{children}{hint}</div>
      </CardContent>
    </Card>
  );
}

/** One row of the profit statement: this period, and the comparison when it's comparable. */
function Line({ label, cur, prev, sign = 1, strong = false, note }: {
  label: React.ReactNode; cur: number; prev: number | null; sign?: 1 | -1; strong?: boolean; note?: string;
}) {
  const fmt = (n: number) => (sign < 0 && n !== 0 ? `−${money(n)}` : money(n));
  return (
    <tr className={strong ? "border-t font-semibold" : ""}>
      <td className="py-1.5 pr-3">{label}{note && <span className="text-xs text-zinc-500"> {note}</span>}</td>
      <td className={`py-1.5 pr-3 text-right ${sign < 0 ? "text-red-600" : ""}`}>{fmt(cur)}</td>
      <td className="py-1.5 text-right text-zinc-500">{prev == null ? "—" : fmt(prev)}</td>
    </tr>
  );
}

export default async function FinancesPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  await requireAdmin();
  const { month } = await searchParams;
  const r = await getFinanceReport(parseYearMonth(month));
  const { current: c, position: pos, expected: exp, selected, comparison, comparable, projection, acquisition: acq, cash } = r;
  // Before the first order there is nothing to compare with: show "—", not zeros.
  const p = comparable ? r.previous : blankPeriod(r.previous);
  const partial = selected.partial;
  const day = (d: Date) => d.toLocaleDateString("ka-GE", { timeZone: r.timeZone, day: "numeric", month: "short" });
  // In a running month expenses are booked per month, so only order results compare fairly.
  const cmp = (n: number) => (partial || !comparable ? null : n);
  const prevOf = (n: number) => (comparable ? n : null);

  return (
    <div className="max-w-7xl mx-auto px-4 pb-10 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">ფინანსები</h1>
          <p className="text-sm text-zinc-500 mt-1">
            {partial
              ? <>{day(selected.start)} – {day(new Date(selected.end.getTime() - 1))} (მიმდინარე){comparable && <>, შედარება: {day(comparison.start)} – {day(new Date(comparison.end.getTime() - 1))}</>}</>
              : <>{monthName(selected.year, selected.month)}{comparable && <>, შედარება: {monthName(comparison.year, comparison.month)}</>}</>}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <a
            href={`/admin/finances/export?month=${monthKey(selected)}`}
            className="inline-flex h-9 items-center rounded-md border bg-white px-3 text-sm hover:bg-zinc-50"
            title="თვის ყველა ფულადი მოძრაობა ბუღალტრისთვის: ბანკი, დამფუძნებლის გადახდები, გაყიდვები"
          >
            ექსპორტი (CSV)
          </a>
          <MonthPicker months={r.months} selected={selected} />
        </div>
      </div>

      {/* Headline */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi title="შემოსავალი (მიტანილი)" value={money(c.totalRevenue)}><Delta cur={c.totalRevenue} prev={p.totalRevenue} /></Kpi>
        <Kpi title="მოგება რეკლამამდე და ხარჯებამდე" value={money(c.grossProfit)}><Delta cur={c.grossProfit} prev={p.grossProfit} /></Kpi>
        <Kpi title="წმინდა მოგება" value={money(c.netProfit)}
          hint={partial ? "თვე ჯერ არ დასრულებულა" : undefined}>
          {!partial && <Delta cur={c.netProfit} prev={p.netProfit} />}
        </Kpi>
        <Kpi title="მიტანილი შეკვეთები" value={String(c.orderCount)} hint={`საშუალო ${money(c.averageOrderValue)}`}>
          <Delta cur={c.orderCount} prev={p.orderCount} />
        </Kpi>
      </div>

      {projection && (
        <p className="text-sm text-zinc-600 bg-white border rounded-xl px-4 py-3">
          ამ ტემპით თვის ბოლოს დაახლოებით: შემოსავალი <b>{money(projection.revenue)}</b> · მოგება რეკლამამდე{" "}
          <b>{money(projection.grossProfit)}</b> · წმინდა მოგება <b>{money(projection.netProfit)}</b> · ~{projection.orderCount} მიტანილი შეკვეთა.{" "}
          <span className="text-zinc-400">უბრალო პროგნოზია: თვის დარჩენილ დღეებს იგივე ტემპით ითვლის.</span>
        </p>
      )}

      {/* Cash-on-delivery health */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi title="მიტანის მაჩვენებელი" value={pct(c.deliveryRate)}
          hint={`${c.refusedCount} უარი · ${c.returnedCount} დაბრუნება`}>
          {p.deliveryRate != null && c.deliveryRate != null && (
            <span className="text-xs">({p.deliveryRate.toFixed(1)}% იყო)</span>
          )}
        </Kpi>
        <Kpi title="რეკლამა 1 მიტანილ შეკვეთაზე" value={c.adCostPerDelivered == null ? "—" : money(c.adCostPerDelivered)}
          hint={partial ? "მარკეტინგი თვის მიხედვით" : undefined}>
          {!partial && c.adCostPerDelivered != null && p.adCostPerDelivered != null && (
            <Delta cur={c.adCostPerDelivered} prev={p.adCostPerDelivered} inverse />
          )}
        </Kpi>
        <Kpi title="წმინდა მოგება 1 მიტანილზე" value={c.netProfitPerDelivered == null ? "—" : money(c.netProfitPerDelivered)}
          hint="ყველა ხარჯის შემდეგ" />
        <Kpi title="ROAS (შემოსავალი / მთელი მარკეტინგი)" value={c.marketingExpenses > 0 ? `${c.roas.toFixed(2)}x` : "—"}
          hint={<>
            ზღვარი {c.breakEvenRoas == null ? "—" : `${c.breakEvenRoas.toFixed(2)}x`}
            {c.profitPerAdLari != null && <> · 1₾ რეკლამა → {c.profitPerAdLari.toFixed(2)}₾ მოგება</>}
          </>}
        />
      </div>

      {/* Where leads cost money, and whether the next purchase is affordable */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi title="რეკლამა 1 ლიდზე" value={acq.costPerLead == null ? "—" : money(acq.costPerLead)}
          hint={`${acq.leads} ლიდი ამ პერიოდში`} />
        <Kpi title="რეკლამა 1 დადასტურებულზე" value={acq.costPerConfirmed == null ? "—" : money(acq.costPerConfirmed)}
          hint={`${acq.confirmed} დადასტურდა${acq.leads > 0 ? ` (${((acq.confirmed / acq.leads) * 100).toFixed(0)}%)` : ""}`} />
        <Kpi title="თავისუფალი თანხა" value={money(cash.freeCash)}
          hint={cash.runwayDays == null ? "ხარჯი ამ პერიოდში არ არის" : `ჰყოფნის ~${Math.floor(cash.runwayDays)} დღე რეკლამასა და ხარჯებს`} />
        <Kpi title="შემდეგი შესყიდვა" value={cash.reorderCost == null ? "—" : money(cash.reorderCost)}
          hint={
            cash.verdict === "now" ? <span className="text-green-700">ახლავე შეგიძლიათ</span>
            : cash.verdict === "after-couriers" ? <span className="text-amber-700">კურიერის ჩარიცხვის შემდეგ</span>
            : cash.verdict === "short" ? <span className="text-red-600">აკლია {money(cash.shortfall)}</span>
            : "შესყიდვა ჯერ არ ყოფილა"
          } />
      </div>
      <p className="-mt-3 text-xs text-zinc-500">
        თავისუფალი თანხა = ბანკი − მომწოდებლის ვალი − გადასახადი (დამფუძნებლის ვალი არ ითვლება). შემდეგი შესყიდვა = ბოლო შესყიდვის ჯამი.
        „კურიერის ჩარიცხვის შემდეგ“ ითვლის მოსალოდნელ {money(exp.fromCouriers)}-ს.
      </p>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Profit statement */}
        <Card>
          <CardHeader><CardTitle>მოგება-ზარალი</CardTitle></CardHeader>
          <CardContent>
            <table className="w-full text-sm">
              <thead className="text-xs text-zinc-500">
                <tr><th /><th className="text-right pr-3 font-normal">ახლა</th><th className="text-right font-normal">შედარება</th></tr>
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
            <p className="text-xs text-zinc-500 mt-3">
              მარჟა: {pct(c.totalRevenue > 0 ? c.grossMargin : null)} რეკლამამდე · {pct(c.totalRevenue > 0 ? c.netMargin : null)} წმინდა.
              {partial && " ხარჯები თვეზეა აღრიცხული, ამიტომ მიმდინარე თვეში მათი შედარება არ ჩანს."}
            </p>
          </CardContent>
        </Card>

        {/* Where the money is */}
        <Card>
          <CardHeader><CardTitle>სად არის ფული (ახლა)</CardTitle></CardHeader>
          <CardContent>
            <table className="w-full text-sm">
              <tbody>
                <tr><td className="py-1.5">ბანკი</td><td className="text-right">{money(pos.bank)}</td></tr>
                {pos.couriers >= 0 && (
                  <tr><td className="py-1.5"><Link href="/admin/remittances" className="hover:underline">კურიერებს გვმართებთ</Link></td><td className="text-right">{money(pos.couriers)}</td></tr>
                )}
                <tr><td className="py-1.5"><Link href="/admin/stocks" className="hover:underline">მარაგი საწყობში</Link> <span className="text-xs text-zinc-500">(თვითღირ.)</span></td><td className="text-right">{money(pos.stock)}</td></tr>
                <tr><td className="py-1.5">ამანათები კურიერთან <span className="text-xs text-zinc-500">(თვითღირ.)</span></td><td className="text-right">{money(pos.withCouriers)}</td></tr>
                {pos.purchasesOnTheWay > 0 && (
                  <tr><td className="py-1.5"><Link href="/admin/purchases" className="hover:underline">გადახდილი, გზაში მყოფი შესყიდვები</Link></td><td className="text-right">{money(pos.purchasesOnTheWay)}</td></tr>
                )}
                <tr className="border-t font-medium"><td className="py-1.5">გვაქვს</td><td className="text-right">{money(pos.assets)}</td></tr>

                {pos.founderLoan > 0 && (
                  <tr><td className="py-1.5"><Link href="/admin/expenses" className="hover:underline">დამფუძნებლის ვალი</Link></td><td className="text-right text-red-600">−{money(pos.founderLoan)}</td></tr>
                )}
                {pos.owedToSuppliers > 0 && (
                  <tr><td className="py-1.5"><Link href="/admin/purchases" className="hover:underline">მომწოდებლებს ვმართებთ</Link></td><td className="text-right text-red-600">−{money(pos.owedToSuppliers)}</td></tr>
                )}
                {pos.couriers < 0 && (
                  <tr><td className="py-1.5"><Link href="/admin/remittances" className="hover:underline">კურიერებს ვმართებთ</Link></td><td className="text-right text-red-600">−{money(-pos.couriers)}</td></tr>
                )}
                {pos.taxOwed != null && pos.taxOwed > 0 && (
                  <tr><td className="py-1.5">გადასახდელი ბრუნვის გადასახადი <span className="text-xs text-zinc-500">(შეფასება)</span></td><td className="text-right text-red-600">−{money(pos.taxOwed)}</td></tr>
                )}
                <tr className="border-t font-medium"><td className="py-1.5">გვმართებს</td><td className="text-right">{pos.liabilities > 0 ? `−${money(pos.liabilities)}` : money(0)}</td></tr>

                <tr className="border-t-2 text-base font-bold">
                  <td className="py-2">ბიზნესის ღირებულება</td>
                  <td className={`text-right ${pos.netWorth >= 0 ? "text-green-700" : "text-red-600"}`}>{money(pos.netWorth)}</td>
                </tr>
              </tbody>
            </table>
            <p className={`text-xs mt-2 ${pos.reconciled ? "text-green-700" : "text-red-600"}`}>
              {pos.reconciled
                ? "✓ ბანკის ჩანაწერები შეთანხმებულია"
                : `⚠ ბანკის ჩანაწერებში სხვაობაა (${money(pos.reconciliationGap)}): რომელიმე ჩანაწერი აკლია ან ზედმეტია.`}
            </p>
            {pos.taxOwed != null && (
              <p className="text-xs text-zinc-500 mt-1">
                გადასახადი = ყველა მიტანილი შეკვეთის შემოსავალი × ახლანდელი განაკვეთი − გადახდილი (TAX ხარჯები).
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Money still to come (forecast, not counted in net worth) */}
      <Card>
        <CardHeader><CardTitle>მოსალოდნელი შემოსავალი</CardTitle></CardHeader>
        <CardContent>
          <div className="grid gap-4 sm:grid-cols-3 text-sm">
            <div className="rounded-md border p-3">
              <div className="text-zinc-500">გზაშია ({exp.onTheWay.count} ამანათი)</div>
              <div className="text-xl font-bold mt-1">{money(exp.onTheWay.net)}</div>
              <div className="text-xs text-zinc-500 mt-1">
                ასაღები {money(exp.onTheWay.cash)} − კურიერის საფასური {money(exp.onTheWay.courierFees)}
              </div>
            </div>
            <div className="rounded-md border p-3">
              <div className="text-zinc-500">გასაგზავნი ({exp.toShip.count} შეკვეთა)</div>
              <div className="text-xl font-bold mt-1">{money(exp.toShip.value)}</div>
              <div className="text-xs text-zinc-500 mt-1">დადასტურებული, ჯერ არ გაგზავნილა</div>
            </div>
            <div className="rounded-md border p-3 bg-zinc-50">
              <div className="text-zinc-500">სულ მოსალოდნელი კურიერებისგან</div>
              <div className="text-xl font-bold mt-1">{money(exp.fromCouriers)}</div>
              <div className="text-xs text-zinc-500 mt-1">
                ახლა გვმართებენ {money(pos.couriers)} + გზაში {money(exp.onTheWay.net)}
              </div>
            </div>
          </div>
          <p className="text-xs text-zinc-500 mt-3">
            პროგნოზია: თუ ყველა ამანათი ჩაბარდა. „სად არის ფული“-ში არ ითვლება, სანამ შეკვეთა არ მიიტანება.
          </p>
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
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <div className="text-sm text-zinc-500">{partial ? "ამ თვეში დღემდე" : monthName(selected.year, selected.month)}</div>
              <div className="text-2xl font-bold mt-1">{money(r.stockSpend.period)}</div>
              {r.stockSpend.periodByFounder > 0 && (
                <div className="text-xs text-zinc-500">მათ შორის პირადად: {money(r.stockSpend.periodByFounder)}</div>
              )}
            </div>
            <div>
              <div className="text-sm text-zinc-500">სულ, დასაწყისიდან</div>
              <div className="text-2xl font-bold mt-1">{money(r.stockSpend.allTime)}</div>
              {r.stockSpend.allTimeByFounder > 0 && (
                <div className="text-xs text-zinc-500">მათ შორის პირადად: {money(r.stockSpend.allTimeByFounder)}</div>
              )}
            </div>
          </div>
          <p className="text-xs text-zinc-500 mt-3">
            შესყიდვებზე გადახდილი თანხა (საქონელი, კარგო, განბაჟება) გადახდის თარიღით. ეს ხარჯი არ არის — მოგებაში
            თვითღირებულებად შედის, როცა ერთეული იყიდება; გაუყიდავი ნაწილი „მარაგში“ ჩანს.
          </p>
        </CardContent>
      </Card>

      {/* Products */}
      <Card>
        <CardHeader><CardTitle>პროდუქტები ({partial ? "თვე დღემდე" : monthName(selected.year, selected.month)})</CardTitle></CardHeader>
        <CardContent>
          {r.products.length === 0 ? (
            <p className="text-sm text-zinc-500">ამ პერიოდში მიტანილი ან დაბრუნებული შეკვეთა არ არის.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-zinc-500">
                  <tr>
                    <th className="py-2 pr-3">პროდუქტი</th>
                    <th className="py-2 pr-3 text-right">მიტანილი</th>
                    <th className="py-2 pr-3 text-right">ერთ.</th>
                    <th className="py-2 pr-3 text-right">დაბრუნ.</th>
                    <th className="py-2 pr-3 text-right">შემოსავალი</th>
                    <th className="py-2 pr-3 text-right">თვითღირ.</th>
                    <th className="py-2 pr-3 text-right">კურიერი</th>
                    <th className="py-2 pr-3 text-right">დაბრუნებების ხარჯი</th>
                    <th className="py-2 pr-3 text-right">მოგება რეკლამამდე</th>
                    {r.ads.synced && <th className="py-2 pr-3 text-right">რეკლამა (მხოლოდ Meta)</th>}
                    {r.ads.synced && <th className="py-2 text-right">მოგება რეკლამის შემდეგ</th>}
                  </tr>
                </thead>
                <tbody>
                  {r.products.map((x) => (
                    <tr key={x.productId ?? x.title} className="border-t">
                      <td className="py-2 pr-3">{x.title}</td>
                      <td className="py-2 pr-3 text-right">{x.delivered}</td>
                      <td className="py-2 pr-3 text-right">{x.units}</td>
                      <td className="py-2 pr-3 text-right">{x.failed || "—"}</td>
                      <td className="py-2 pr-3 text-right">{money(x.revenue)}</td>
                      <td className="py-2 pr-3 text-right text-zinc-600">{money(x.productCost)}</td>
                      <td className="py-2 pr-3 text-right text-zinc-600">{money(x.deliveryCosts)}</td>
                      <td className="py-2 pr-3 text-right text-zinc-600">{x.failedCosts ? money(x.failedCosts) : "—"}</td>
                      <td className={`py-2 pr-3 text-right ${x.profit < 0 ? "text-red-600" : ""}`}>
                        {money(x.profit)}
                        {x.delivered > 0 && <span className="block text-xs text-zinc-500">{money(x.profit / x.delivered)} / შეკვ.</span>}
                      </td>
                      {r.ads.synced && (
                        <td className="py-2 pr-3 text-right text-zinc-600">
                          {x.adSpend ? money(x.adSpend) : "—"}
                          {x.roas != null && <span className="block text-xs text-zinc-500">ROAS {x.roas.toFixed(2)}x</span>}
                        </td>
                      )}
                      {r.ads.synced && (
                        <td className={`py-2 text-right font-medium ${x.profitAfterAds < 0 ? "text-red-600" : ""}`}>
                          {money(x.profitAfterAds)}
                          {x.delivered > 0 && <span className="block text-xs font-normal text-zinc-500">{money(x.profitAfterAds / x.delivered)} / შეკვ.</span>}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {!r.ads.synced ? (
            <p className="text-xs text-zinc-500 mt-2">
              რეკლამა პროდუქტებზე ნაწილდება Meta-ს ჩართვის შემდეგ (<Link href="/admin/settings" className="underline">პარამეტრები</Link>).
            </p>
          ) : r.ads.unassigned > 0 ? (
            <p className="text-xs text-amber-700 mt-2">
              {money(r.ads.unassigned)} რეკლამა კამპანიებზეა, რომლებიც პროდუქტზე არ არის მიბმული —{" "}
              <Link href="/admin/settings" className="underline">მიაბით პარამეტრებში</Link>.
            </p>
          ) : null}
        </CardContent>
      </Card>

      {/* History */}
      <Card>
        <CardHeader><CardTitle>თვეების მიხედვით</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto space-y-4">
          <MonthlyTrend rows={[...r.history].reverse()} />
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-zinc-500">
              <tr>
                <th className="py-2 pr-3">თვე</th>
                <th className="py-2 pr-3 text-right">შემოსავალი</th>
                <th className="py-2 pr-3 text-right">მოგება რეკლამამდე</th>
                <th className="py-2 pr-3 text-right">მარკეტინგი</th>
                <th className="py-2 pr-3 text-right">წმინდა მოგება</th>
                <th className="py-2 pr-3 text-right">მიტანილი</th>
                <th className="py-2 text-right">მიტანის %</th>
              </tr>
            </thead>
            <tbody>
              {r.history.map((h) => (
                <tr key={`${h.year}-${h.month}`} className="border-t">
                  <td className="py-2 pr-3">
                    <Link href={`/admin/finances?month=${monthKey(h)}`} className="hover:underline">
                      {monthName(h.year, h.month)}
                    </Link>
                    {h.partial && <span className="text-xs text-zinc-500"> (მიმდინარე)</span>}
                  </td>
                  <td className="py-2 pr-3 text-right">{money(h.revenue)}</td>
                  <td className="py-2 pr-3 text-right">{money(h.grossProfit)}</td>
                  <td className="py-2 pr-3 text-right text-zinc-600">{money(h.marketing)}</td>
                  <td className={`py-2 pr-3 text-right font-medium ${h.netProfit < 0 ? "text-red-600" : ""}`}>{money(h.netProfit)}</td>
                  <td className="py-2 pr-3 text-right">{h.delivered}</td>
                  <td className="py-2 text-right">{pct(h.deliveryRate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}

