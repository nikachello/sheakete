import Link from "next/link";
import type { PeriodFinancials } from "@/types/financial.types";
import type { UnitEconomics } from "@/services/financial/unit-economics.service";
import type { ExpectedIncome, NetPosition } from "@/services/financial/finance-report.service";
import type { GroupOutcome, ProductOrderBreakdown } from "@/lib/unit-economics";
import { PerOrderProfit } from "./PerOrderProfit";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Stat, StatGrid } from "@/components/admin/ui/stat";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";

const money = formatMoney;
const days = (n: number | null) => (n == null ? "—" : `${n < 10 ? n.toFixed(1) : Math.round(n)} დღე`);

function Outcomes({ title, rows }: { title: string; rows: GroupOutcome[] }) {
  const shown = rows.slice(0, 8);
  return (
    <table className="w-full text-body tabular-nums">
      <thead className="text-caption text-zinc-500">
        <tr>
          <th className="pb-1 text-left font-normal">{title}</th>
          <th className="pb-1 pl-3 text-right font-normal">მიტანილი</th>
          <th className="pb-1 pl-3 text-right font-normal">უარი</th>
          <th className="pb-1 pl-3 text-right font-normal">უარის %</th>
          <th className="pb-1 pl-3 text-right font-normal">დაკარგული</th>
        </tr>
      </thead>
      <tbody>
        {shown.map((g) => (
          <tr key={g.key} className="border-t border-zinc-100">
            <td className="max-w-[220px] truncate py-1.5 pr-3" title={g.key}>{g.key}</td>
            <td className="py-1.5 pl-3 text-right">{g.delivered}</td>
            <td className="py-1.5 pl-3 text-right">{g.failed || "—"}</td>
            <td className={cn("py-1.5 pl-3 text-right", g.failed > 0 && g.failedRate >= 50 && "text-red-700")}>
              {g.failed ? `${g.failedRate.toFixed(0)}%` : "—"}
            </td>
            <td className="py-1.5 pl-3 text-right text-zinc-600">{g.lost ? money(g.lost) : "—"}</td>
          </tr>
        ))}
      </tbody>
      {rows.length > shown.length && (
        <tfoot>
          <tr><td colSpan={5} className="pt-1.5 text-caption text-zinc-500">და კიდევ {rows.length - shown.length}</td></tr>
        </tfoot>
      )}
    </table>
  );
}

/** Profit per order, the cost of refusals, break-even targets, cash cycle, stock turnover and repeat buyers. */
export function UnitEconomicsSection({ unit, products, current: c, costPerLead, position: pos, expected: exp }: {
  unit: UnitEconomics;
  /** Per-order breakdown of each product, for the product filter. */
  products: ProductOrderBreakdown[];
  current: PeriodFinancials;
  costPerLead: number | null;
  position: NetPosition;
  expected: ExpectedIncome;
}) {
  const { perOrder: o, breakEven: be, cashCycle: cc, stock, repeat } = unit;
  const outcomes = c.orderCount + c.failedDeliveryCount;
  const stuck = exp.onTheWay.cash + Math.max(0, pos.couriers);
  const adOver = be.maxAdCostPerDelivered != null && c.adCostPerDelivered != null && c.adCostPerDelivered > be.maxAdCostPerDelivered;
  const leadOver = be.maxCostPerLead != null && costPerLead != null && costPerLead > be.maxCostPerLead;

  return (
    <>
      <div className="grid gap-5 lg:grid-cols-2">
        <PerOrderProfit all={o} products={products} />

        <Card>
          <CardHeader><CardTitle>უარის და დაბრუნების ფასი</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {outcomes === 0 ? <p className="text-zinc-500">ამ პერიოდში დასრულებული ამანათი არ არის.</p> : (
              <>
                <p>
                  <b className="text-stat tabular-nums">{money(c.failedDeliveryCosts)}</b>{" "}
                  <span className="text-zinc-600">
                    დაიკარგა {c.failedDeliveryCount} ამანათზე ({c.refusedCount} უარი, {c.returnedCount} დაბრუნება),
                    {" "}{outcomes} დასრულებულიდან {((c.failedDeliveryCount / outcomes) * 100).toFixed(0)}%.
                  </span>
                </p>
                <Outcomes title="ქალაქი / სოფელი" rows={unit.byCity} />
                {unit.byCourier.length > 1 && <Outcomes title="კურიერი" rows={unit.byCourier} />}
                {unit.refusalReasons.length > 0 && (
                  <div>
                    <p className="mb-1.5 text-caption text-zinc-500">რატომ მოვიდა უკან</p>
                    <ul className="space-y-1.5">
                      {unit.refusalReasons.map((r) => (
                        <li key={r.reason} className="grid grid-cols-[11rem_1fr_2rem] items-center gap-2">
                          <span className="truncate">{r.reason}</span>
                          <span className="h-1.5 rounded-full bg-zinc-100">
                            <span className="block h-1.5 rounded-full bg-zinc-900" style={{ width: `${(r.count / unit.refusalReasons[0].count) * 100}%` }} />
                          </span>
                          <span className="text-right tabular-nums text-zinc-600">{r.count}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <p className="text-caption text-zinc-500">
                  დაკარგული = კურიერის საფასური უკან მოსულ ამანათებზე.
                </p>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="space-y-2">
        <StatGrid>
          <Stat label="მაქს. რეკლამა 1 მიტანილზე" tone={adOver ? "critical" : "default"}
            value={be.maxAdCostPerDelivered == null ? "—" : money(be.maxAdCostPerDelivered)}
            hint={c.adCostPerDelivered == null ? "რეკლამის ხარჯი არ არის" : `ახლა ${money(c.adCostPerDelivered)}`} />
          <Stat label="მაქს. რეკლამა 1 ლიდზე" tone={leadOver ? "critical" : "default"}
            value={be.maxCostPerLead == null ? "—" : money(be.maxCostPerLead)}
            hint={costPerLead == null ? "რეკლამის ხარჯი არ არის" : `ახლა ${money(costPerLead)}`} />
          <Stat label="საჭირო მიტანილი შეკვეთა დღეში"
            tone={be.ordersPerDayNeeded == null && c.orderCount > 0 ? "critical" : "default"}
            value={be.ordersPerDayNeeded == null ? "—" : be.ordersPerDayNeeded.toFixed(1)}
            hint={
              c.orderCount === 0 ? "მიტანილი შეკვეთა არ არის"
              : be.ordersPerDayNeeded == null ? "რეკლამის შემდეგ შეკვეთა ზარალიანია"
              : be.fixedPerDay <= 0 ? `ფიქსირებული ხარჯი არ არის · ახლა ${be.ordersPerDayNow.toFixed(1)} დღეში`
              : `ფიქსირებული ხარჯი ${money(be.fixedPerDay)} დღეში · ახლა ${be.ordersPerDayNow.toFixed(1)}`
            } />
          <Stat label="დარიცხული ბრუნვის გადასახადი"
            value={c.turnoverTaxRate > 0 ? money(c.turnoverTax) : "—"}
            hint={c.turnoverTaxRate > 0
              ? <>{c.turnoverTaxRate}% ამ პერიოდის შემოსავალზე{pos.taxOwed != null && <> · სულ გადასახდელი {money(pos.taxOwed)}</>}</>
              : <>განაკვეთი 0%-ია. <Link href="/admin/settings" className="underline underline-offset-2">პარამეტრები</Link></>} />
        </StatGrid>
        <p className="text-caption text-zinc-500">
          მაქსიმუმი = მოგება რეკლამამდე, გაყოფილი მიტანილ შეკვეთებზე ან ლიდებზე: ამაზე ძვირი რეკლამა ზარალს ნიშნავს.
          საჭირო შეკვეთა = ფიქსირებული ხარჯი დღეში ÷ რეკლამის შემდეგ დარჩენილი მოგება 1 შეკვეთაზე.
        </p>
      </div>

      <StatGrid>
        <Stat label="გაგზავნიდან ჩარიცხვამდე" value={days(cc.shipToPaidDays ?? cc.deliveredToPaidDays)}
          hint={cc.orders === 0 ? "ამ პერიოდში ჩარიცხვა არ ყოფილა"
            : <>{cc.shipToPaidDays == null ? "მიტანიდან ითვლება" : `მიტანიდან ${days(cc.deliveredToPaidDays)}`} · {cc.orders} შეკვეთა</>} />
        <Stat label="ფული კურიერთან" href="/admin/remittances" value={money(stuck)}
          hint={<>გზაში {money(exp.onTheWay.cash)} ({exp.onTheWay.count}){pos.couriers > 0 && <> · ჩასარიცხი {money(pos.couriers)}</>}</>} />
        <Stat label="მარაგი ჰყოფნის" href="/admin/stocks" value={days(stock.daysOfStock)}
          hint={<>თვითღირებულება {money(pos.stock + pos.withCouriers)}{stock.turnsPerYear != null && <> · წელიწადში {stock.turnsPerYear.toFixed(0)} ბრუნვა</>}</>} />
        <Stat label="განმეორებითი მყიდველები" value={repeat.share == null ? "—" : `${repeat.share.toFixed(0)}%`}
          hint={repeat.orders === 0 ? "მიტანილი შეკვეთა არ არის" : `${repeat.repeat} შეკვეთა ${repeat.orders}-დან, ტელეფონის ნომრით`} />
      </StatGrid>
    </>
  );
}
