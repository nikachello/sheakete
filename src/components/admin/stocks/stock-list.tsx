"use client";

import { Stock } from "@prisma-client";
import { formatMoney } from "@/lib/money";
import { availableUnits, type StockSeverity } from "@/lib/stock";

interface StockListProps {
  stocks: Stock[];
  /** Severity per product from the stock alerts; missing = enough stock. */
  severity: Record<string, StockSeverity>;
}

const STATUS: Record<StockSeverity, { icon: string; text: string }> = {
  CRITICAL: { icon: "🔴", text: "შეუკვეთეთ ახლავე" },
  WARNING: { icon: "🟡", text: "მალე შესაკვეთია" },
  INFO: { icon: "🟢", text: "საკმარისია" },
};

export function StockList({ stocks, severity }: StockListProps) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full">
        <thead>
          <tr className="border-b">
            <th className="text-left p-2">პროდუქტი</th>
            <th className="text-right p-2">ადგილზე</th>
            <th className="text-right p-2">დარეზერვებული</th>
            <th className="text-right p-2">ხელმისაწვდომი</th>
            <th className="text-right p-2">საშუალო ფასი</th>
            <th className="text-right p-2">ღირებულება</th>
            <th className="text-center p-2">სტატუსი</th>
          </tr>
        </thead>
        <tbody>
          {stocks.map((stock) => {
            const available = availableUnits(stock);
            const value =
              (stock.quantityOnHand || 0) * (stock.averageCost || 0);
            const { icon: status, text: statusText } = STATUS[severity[stock.productId] ?? "INFO"];

            return (
              <tr key={stock.id} className="border-b hover:bg-gray-50">
                <td className="p-2">
                  <div className="font-medium">{stock.productTitle}</div>
                  <div className="text-xs text-gray-500">{stock.productId}</div>
                </td>
                <td className="text-right p-2">{stock.quantityOnHand || 0}</td>
                <td className="text-right p-2 text-gray-600">
                  {stock.quantityReserved < 0 ? (
                    <span className="text-red-600" title="შეცდომაა: გადათვალეთ რეზერვი">
                      {stock.quantityReserved} ⚠
                    </span>
                  ) : (
                    stock.quantityReserved || 0
                  )}
                </td>
                <td className="text-right p-2 font-bold">{available}</td>
                <td className="text-right p-2">
                  {formatMoney((stock.averageCost || 0))}
                </td>
                <td className="text-right p-2">{formatMoney(value)}</td>
                <td className="text-center p-2">
                  <span title={statusText}>{status}</span>
                  <span className="block text-xs text-gray-500">{statusText}</span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
