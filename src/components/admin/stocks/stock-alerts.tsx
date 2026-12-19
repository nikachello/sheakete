"use client";

import Link from "next/link";
import { StockAlert } from "@/types/stock.types";

interface StockAlertsProps {
  alerts: StockAlert[];
}

export function StockAlerts({ alerts }: StockAlertsProps) {
  return (
    <div className="space-y-3">
      {alerts.map((alert) => (
        <div
          key={alert.productId}
          className={`p-4 rounded border-l-4 ${
            alert.severity === "CRITICAL"
              ? "bg-red-50 border-red-600"
              : alert.severity === "WARNING"
                ? "bg-orange-50 border-orange-600"
                : "bg-blue-50 border-blue-600"
          }`}
        >
          <div className="flex justify-between items-start">
            <div className="flex-1">
              <div className="font-bold">{alert.productTitle}</div>
              <div className="text-sm mt-1 space-y-1">
                <div>
                  ადგილზე: <strong>{alert.quantityOnHand}</strong> |
                  დარეზერვებული: <strong>{alert.quantityReserved}</strong> |
                  ხელმისაწვდომი:{" "}
                  <strong
                    className={
                      alert.quantityAvailable <= 0 ? "text-red-600" : ""
                    }
                  >
                    {alert.quantityAvailable}
                  </strong>
                </div>
                <div>
                  გაყიდვები:{" "}
                  <strong>
                    {alert.dailySalesVelocity.toFixed(1)} ცალი/დღეში
                  </strong>
                </div>
                <div>
                  {alert.daysUntilStockout < 1 ? (
                    <span className="text-red-600 font-bold">⚠️ დღეს</span>
                  ) : Number.isFinite(alert.daysUntilStockout) ? (
                    <span>
                      დღე ამოწურვამდე:{" "}
                      <strong>~{Math.floor(alert.daysUntilStockout)} დღე</strong>
                      <span className="text-gray-600"> · ახალი შესყიდვა ჩამოდის ~{alert.restockLeadDays} დღეში</span>
                    </span>
                  ) : (
                    <span className="text-gray-600">ბოლო 30 დღეში არ გაყიდულა</span>
                  )}
                </div>
              </div>
            </div>
            <div>
              {alert.severity === "CRITICAL" && (
                <Link href="/admin/purchases" className="px-3 py-1 bg-red-600 text-white text-sm rounded hover:bg-red-700">
                  სასწრაფოდ შეკვეთა
                </Link>
              )}
              {alert.severity === "WARNING" && (
                <Link href="/admin/purchases" className="px-3 py-1 bg-orange-600 text-white text-sm rounded hover:bg-orange-700">
                  შეკვეთა
                </Link>
              )}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
