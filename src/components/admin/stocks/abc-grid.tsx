"use client";

import { ABCClassification } from "@/services/inventory/abc-analysis.service";
import { formatMoney } from "@/lib/money";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Table, TableBody, TableBox, TableCell, TableEmpty, TableHead, TableHeader, TableRow } from "@/components/ui/table";

interface ABCGridProps {
  data: ABCClassification[];
}

const CLASSES: { key: "A" | "B" | "C"; tone: BadgeTone; label: string }[] = [
  { key: "A", tone: "success", label: "მაღალი პრიორიტეტი, დიდი მარაგი" },
  { key: "B", tone: "info", label: "საშუალო მარაგი" },
  { key: "C", tone: "neutral", label: "მარაგი შეამცირეთ" },
];

export function ABCGrid({ data }: ABCGridProps) {
  const totalRevenue = data.reduce((sum, i) => sum + i.revenue, 0);
  const byClass = CLASSES.map((c) => {
    const items = data.filter((d) => d.category === c.key);
    const revenue = items.reduce((sum, i) => sum + i.revenue, 0);
    return { ...c, items, share: totalRevenue > 0 ? (revenue / totalRevenue) * 100 : 0 };
  });

  return (
    <div>
      <dl className="grid grid-cols-3 gap-px border-y border-zinc-200 bg-zinc-200">
        {byClass.map((c) => (
          <div key={c.key} className="bg-white px-4 py-2.5">
            <dt className="flex items-center gap-1.5 text-caption text-zinc-500">
              <Badge tone={c.tone}>{c.key}</Badge> {c.label}
            </dt>
            <dd className="mt-1 tabular-nums">
              <b>{c.items.length}</b> პროდუქტი · {c.share.toFixed(1)}% შემოსავლის
            </dd>
          </div>
        ))}
      </dl>
      <TableBox className="max-h-96">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>კლასი</TableHead>
              <TableHead>პროდუქტი</TableHead>
              <TableHead numeric>გაიყიდა</TableHead>
              <TableHead numeric>საშ. ფასი</TableHead>
              <TableHead numeric>შემოსავალი</TableHead>
              <TableHead numeric>წილი</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.length === 0 && <TableEmpty colSpan={6}>ბოლო 3 თვეში გაყიდვა არ არის.</TableEmpty>}
            {byClass.flatMap((c) =>
              c.items.map((item) => (
                <TableRow key={item.productId}>
                  <TableCell><Badge tone={c.tone}>{c.key}</Badge></TableCell>
                  <TableCell>{item.productTitle}</TableCell>
                  <TableCell numeric>{item.unitsSold}</TableCell>
                  <TableCell numeric>{formatMoney(item.averagePrice)}</TableCell>
                  <TableCell numeric className="font-bold">{formatMoney(item.revenue)}</TableCell>
                  <TableCell numeric className="text-zinc-600">{item.revenuePercentage.toFixed(1)}%</TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </TableBox>
    </div>
  );
}
