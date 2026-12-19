"use client";

import { Stock } from "@prisma-client";
import { formatMoney } from "@/lib/money";
import { availableUnits, type StockSeverity } from "@/lib/stock";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Table, TableBody, TableBox, TableCell, TableHead, TableHeader, TableRow, TableEmpty } from "@/components/ui/table";

interface StockListProps {
  stocks: Stock[];
  /** Severity per product from the stock alerts; missing = enough stock. */
  severity: Record<string, StockSeverity>;
}

const STATUS: Record<StockSeverity, { tone: BadgeTone; text: string }> = {
  CRITICAL: { tone: "critical", text: "შეუკვეთეთ ახლავე" },
  WARNING: { tone: "warning", text: "მალე შესაკვეთია" },
  INFO: { tone: "success", text: "საკმარისია" },
};

export function StockList({ stocks, severity }: StockListProps) {
  return (
    <TableBox className="max-h-[calc(100dvh-8rem)] border-t border-zinc-200">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead stickyLeft>პროდუქტი</TableHead>
            <TableHead numeric>ადგილზე</TableHead>
            <TableHead numeric>დარეზერვებული</TableHead>
            <TableHead numeric>ხელმისაწვდომი</TableHead>
            <TableHead numeric>საშუალო ფასი</TableHead>
            <TableHead numeric>ღირებულება</TableHead>
            <TableHead>სტატუსი</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {stocks.length === 0 && <TableEmpty colSpan={7}>პროდუქტები ჯერ არ არის.</TableEmpty>}
          {stocks.map((stock) => {
            const available = availableUnits(stock);
            const value = (stock.quantityOnHand || 0) * (stock.averageCost || 0);
            const status = STATUS[severity[stock.productId] ?? "INFO"];

            return (
              <TableRow key={stock.id}>
                <TableCell stickyLeft className="font-bold" title={stock.productId}>{stock.productTitle}</TableCell>
                <TableCell numeric>{stock.quantityOnHand || 0}</TableCell>
                <TableCell numeric className="text-zinc-600">
                  {stock.quantityReserved < 0 ? (
                    <span className="text-red-700" title="შეცდომაა: გადათვალეთ რეზერვი">{stock.quantityReserved}</span>
                  ) : (
                    stock.quantityReserved || 0
                  )}
                </TableCell>
                <TableCell numeric className="font-bold">{available}</TableCell>
                <TableCell numeric>{formatMoney(stock.averageCost || 0)}</TableCell>
                <TableCell numeric>{formatMoney(value)}</TableCell>
                <TableCell><Badge tone={status.tone}>{status.text}</Badge></TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableBox>
  );
}
