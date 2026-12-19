"use client";

import Link from "next/link";
import { StockAlert } from "@/types/stock.types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface StockAlertsProps {
  alerts: StockAlert[];
}

export function StockAlerts({ alerts }: StockAlertsProps) {
  return (
    <ul className="border-t border-zinc-200">
      {alerts.map((alert) => (
        <li key={alert.productId} className="flex flex-col gap-2 border-b border-zinc-100 px-4 py-2.5 last:border-0 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold">{alert.productTitle}</span>
              {alert.severity === "CRITICAL" && <Badge tone="critical">{alert.daysUntilStockout < 1 ? "ამოიწურება დღეს" : "სასწრაფო"}</Badge>}
              {alert.severity === "WARNING" && <Badge tone="warning">მალე</Badge>}
            </div>
            <div className="text-caption text-zinc-600 tabular-nums">
              ადგილზე {alert.quantityOnHand} · დარეზერვებული {alert.quantityReserved} · ხელმისაწვდომი{" "}
              <span className={alert.quantityAvailable <= 0 ? "text-red-700" : undefined}>{alert.quantityAvailable}</span>
              {" "}· {alert.dailySalesVelocity.toFixed(1)} ცალი დღეში
              {alert.daysUntilStockout >= 1 && Number.isFinite(alert.daysUntilStockout) && (
                <> · ამოწურვამდე ~{Math.floor(alert.daysUntilStockout)} დღე, შესყიდვა ჩამოდის ~{alert.restockLeadDays} დღეში</>
              )}
              {!Number.isFinite(alert.daysUntilStockout) && <> · ბოლო 30 დღეში არ გაყიდულა</>}
            </div>
          </div>
          {(alert.severity === "CRITICAL" || alert.severity === "WARNING") && (
            <Button asChild size="sm" variant="outline" className="self-start sm:self-auto">
              <Link href="/admin/purchases">შესყიდვა</Link>
            </Button>
          )}
        </li>
      ))}
    </ul>
  );
}
