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

export function ExpenseChart({ data: all }: ExpenseChartProps) {
  // Skip the empty months before the first expense.
  const first = all.findIndex((d) => d.total > 0);
  const data = first === -1 ? [] : all.slice(first);
  const maxValue = Math.max(1, ...data.map((d) => d.total));

  if (!data.length) return <p className="text-sm text-gray-500">ხარჯი ჯერ არ არის.</p>;

  return (
    <div className="space-y-4">
      {data.map((item, index) => (
        <div key={index}>
          <div className="flex justify-between text-sm mb-1">
            <span>{item.month}</span>
            <span className="font-bold">{formatMoney(item.total)}</span>
          </div>
          <div className="w-full bg-gray-200 rounded-full h-6 overflow-hidden">
            <div className="h-full flex">
              <div
                className="bg-blue-600 h-full"
                style={{ width: `${(item.marketing / maxValue) * 100}%` }}
                title={`მარკეტინგი: ${formatMoney(item.marketing)}`}
              />
              <div
                className="bg-green-600 h-full"
                style={{ width: `${(item.operating / maxValue) * 100}%` }}
                title={`ოპერაციები: ${formatMoney(item.operating)}`}
              />
            </div>
          </div>
          <div className="flex justify-between text-xs text-gray-600 mt-1">
            <span>მარკეტინგი: {formatMoney(item.marketing)}</span>
            <span>ოპერაციები: {formatMoney(item.operating)}</span>
          </div>
        </div>
      ))}
    </div>
  );
}
