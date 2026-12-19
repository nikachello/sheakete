"use client";

import { formatMoney } from "@/lib/money";

interface ExpenseChartProps {
  data: Array<{
    month: string;
    total: number;
    marketing: number;
    operating: number;
  }>;
}

/** One thin stacked bar per month: marketing dark, operating light. */
export function ExpenseChart({ data: all }: ExpenseChartProps) {
  // Skip the empty months before the first expense.
  const first = all.findIndex((d) => d.total > 0);
  const data = first === -1 ? [] : all.slice(first);
  const maxValue = Math.max(1, ...data.map((d) => d.total));

  if (!data.length) return <p className="text-body text-zinc-500">ხარჯი ჯერ არ არის.</p>;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-4 text-caption text-zinc-500">
        <span><span className="mr-1 inline-block size-2 rounded-sm bg-zinc-900" />მარკეტინგი</span>
        <span><span className="mr-1 inline-block size-2 rounded-sm bg-zinc-300" />საოპერაციო</span>
      </div>
      {data.map((item) => (
        <div key={item.month}>
          <div className="mb-1 flex justify-between">
            <span>{item.month}</span>
            <span className="font-bold tabular-nums">{formatMoney(item.total)}</span>
          </div>
          <div
            className="flex h-2 w-full overflow-hidden rounded-full bg-zinc-100"
            title={`მარკეტინგი: ${formatMoney(item.marketing)}, საოპერაციო: ${formatMoney(item.operating)}`}
          >
            <div className="h-full bg-zinc-900" style={{ width: `${(item.marketing / maxValue) * 100}%` }} />
            <div className="h-full bg-zinc-300" style={{ width: `${(item.operating / maxValue) * 100}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}
