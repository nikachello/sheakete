"use client";

import { useState } from "react";
import type { OrderBreakdown, ProductOrderBreakdown } from "@/lib/unit-economics";
import { Card, CardContent, CardHeaderRow } from "@/components/ui/card";
import { NativeSelect } from "@/components/admin/ui/field";
import { Table, TableBox, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";

const money = formatMoney;
const keyOf = (p: ProductOrderBreakdown) => p.productId ?? p.title;

/** One line of "what a delivered order leaves": a cost is shown with a minus. */
function Step({ label, value, cost = false, strong = false, share }: {
  label: string; value: number; cost?: boolean; strong?: boolean; share?: number;
}) {
  const td = cn("py-1.5", strong && "border-t border-zinc-200 font-bold");
  return (
    <tr>
      <td className={cn(td, "pr-3")}>{label}</td>
      <td className={cn(td, "pr-3 text-right", cost && "text-zinc-600", strong && value < 0 && "text-red-700")}>
        {cost && value !== 0 ? `−${money(value)}` : money(value)}
      </td>
      <td className={cn(td, "w-14 text-right text-caption text-zinc-500")}>
        {share == null || !Number.isFinite(share) ? "" : `${share.toFixed(0)}%`}
      </td>
    </tr>
  );
}

/**
 * What one delivered order leaves: for the whole shop (every cost counted),
 * or for one product (its own price, costs, refusals and ads; shared costs are not split).
 */
export function PerOrderProfit({ all, products }: { all: OrderBreakdown | null; products: ProductOrderBreakdown[] }) {
  const [picked, setPicked] = useState("");
  const p = products.find((x) => keyOf(x) === picked) ?? null;
  const price = p ? p.price : all?.price ?? 0;
  const of = (n: number) => (price > 0 ? (n / price) * 100 : undefined);

  return (
    <Card>
      <CardHeaderRow
        title="ერთი მიტანილი შეკვეთის მოგება"
        actions={products.length > 0 && (
          <NativeSelect className="w-auto max-w-[220px]" aria-label="პროდუქტი" value={p ? picked : ""} onChange={(e) => setPicked(e.target.value)}>
            <option value="">ყველა პროდუქტი</option>
            {products.map((x) => <option key={keyOf(x)} value={keyOf(x)}>{x.title}</option>)}
          </NativeSelect>
        )}
      />
      <CardContent>
        {p ? (
          <>
            <table className="w-full text-body tabular-nums">
              <tbody>
                <Step label="საშუალო ფასი" value={p.price} />
                <Step label="პროდუქტის თვითღირებულება" value={p.productCost} cost share={of(p.productCost)} />
                <Step label="კურიერი და დამატებითი ხარჯი" value={p.delivery} cost share={of(p.delivery)} />
                <Step label="უარების და დაბრუნებების წილი" value={p.refusals} cost share={of(p.refusals)} />
                {p.ads != null && <Step label="ამ პროდუქტის რეკლამა" value={p.ads} cost share={of(p.ads)} />}
                <Step label={p.ads != null ? "მოგება 1 შეკვეთაზე" : "მოგება 1 შეკვეთაზე რეკლამამდე"} value={p.net} strong share={of(p.net)} />
              </tbody>
            </table>
            <p className="mt-3 text-caption text-zinc-500">
              საშუალო {p.orders} მიტანილ შეკვეთაზე{p.failed > 0 && `, ${p.failed} უკან მოვიდა`}. საერთო ხარჯები (ქირა, ხელფასი, გადასახადი) პროდუქტებზე არ ნაწილდება.
              {p.ads == null && " რეკლამა პროდუქტზე გამოჩნდება, როცა Meta-ს კამპანიები პროდუქტებს მიებმება."}
            </p>
          </>
        ) : !all ? <p className="text-zinc-500">ამ პერიოდში მიტანილი შეკვეთა არ არის.</p> : (
          <>
            <table className="w-full text-body tabular-nums">
              <tbody>
                <Step label="საშუალო ფასი" value={all.price} />
                <Step label="პროდუქტის თვითღირებულება" value={all.productCost} cost share={of(all.productCost)} />
                <Step label="კურიერი და დამატებითი ხარჯი" value={all.delivery} cost share={of(all.delivery)} />
                <Step label="უარების და დაბრუნებების წილი" value={all.refusals} cost share={of(all.refusals)} />
                {all.tax > 0 && <Step label="ბრუნვის გადასახადი" value={all.tax} cost share={of(all.tax)} />}
                <Step label="რეკლამა" value={all.ads} cost share={of(all.ads)} />
                {all.overhead > 0 && <Step label="საოპერაციო ხარჯები" value={all.overhead} cost share={of(all.overhead)} />}
                <Step label="წმინდა მოგება 1 შეკვეთაზე" value={all.net} strong share={of(all.net)} />
              </tbody>
            </table>
            <p className="mt-3 text-caption text-zinc-500">
              საშუალო {all.orders} მიტანილ შეკვეთაზე. პროცენტი ფასის წილია. უარის ხარჯი მიტანილ შეკვეთებზეა გადანაწილებული.
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}

/** One row per product: what a delivered order of it sells for, costs and leaves. */
export function ProductProfitTable({ products, period }: { products: ProductOrderBreakdown[]; period: string }) {
  if (products.length === 0) return null;
  const adsKnown = products.some((p) => p.ads != null);
  const cost = (n: number) => (n ? `−${money(n)}` : "—");
  return (
    <Card>
      <CardHeaderRow
        title={`მოგება 1 შეკვეთაზე პროდუქტების მიხედვით (${period})`}
        description="თითო პროდუქტის საკუთარი ფასი, ხარჯები და რეკლამა ერთ მიტანილ შეკვეთაზე. საერთო ხარჯები არ ნაწილდება."
      />
      <TableBox className="border-t border-zinc-200">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead stickyLeft>პროდუქტი</TableHead>
              <TableHead numeric>მიტანილი შეკვეთა</TableHead>
              <TableHead numeric>გაყიდული ერთ.</TableHead>
              <TableHead numeric>საშ. შეკვეთა</TableHead>
              <TableHead numeric>თვითღირ.</TableHead>
              <TableHead numeric>კურიერი</TableHead>
              <TableHead numeric>უარების წილი</TableHead>
              {adsKnown && <TableHead numeric>რეკლამა</TableHead>}
              <TableHead numeric>{adsKnown ? "მოგება 1 შეკვეთაზე" : "მოგება რეკლამამდე"}</TableHead>
              <TableHead numeric>მარჟა</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {products.map((p) => (
              <TableRow key={keyOf(p)}>
                <TableCell stickyLeft className="max-w-[260px] truncate">{p.title}</TableCell>
                <TableCell numeric>{p.orders}</TableCell>
                <TableCell numeric>
                  {p.units}
                  {p.units !== p.orders && <span className="block text-caption text-zinc-500">{(p.units / p.orders).toFixed(1)} / შეკვ.</span>}
                </TableCell>
                <TableCell numeric>{money(p.price)}</TableCell>
                <TableCell numeric className="text-zinc-600">{cost(p.productCost)}</TableCell>
                <TableCell numeric className="text-zinc-600">{cost(p.delivery)}</TableCell>
                <TableCell numeric className="text-zinc-600">{cost(p.refusals)}</TableCell>
                {adsKnown && <TableCell numeric className="text-zinc-600">{p.ads == null ? "—" : cost(p.ads)}</TableCell>}
                <TableCell numeric className={cn("font-bold", p.net < 0 && "text-red-700")}>{money(p.net)}</TableCell>
                <TableCell numeric className={cn(p.net < 0 && "text-red-700")}>{p.margin == null ? "—" : `${p.margin.toFixed(0)}%`}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableBox>
    </Card>
  );
}
