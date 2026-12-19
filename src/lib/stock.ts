// Stock arithmetic shared by the stock page, alerts and the Today screen.
// Client-safe: nothing here touches the database.

export type StockSeverity = "CRITICAL" | "WARNING" | "INFO";

/**
 * Units that can still be sold: on the shelf minus what confirmed orders hold.
 * A reserved count below zero is a bookkeeping error, never extra stock, so it
 * is read as zero; and availability never goes below zero.
 */
export function availableUnits(stock: { quantityOnHand: number | null; quantityReserved: number | null }): number {
  const onHand = stock.quantityOnHand ?? 0;
  const reserved = Math.max(0, stock.quantityReserved ?? 0);
  return Math.max(0, onHand - reserved);
}

/** Days until the available units run out at the current pace (Infinity when nothing sells). */
export function daysUntilStockout(available: number, unitsPerDay: number): number {
  if (available <= 0) return 0;
  return unitsPerDay > 0 ? available / unitsPerDay : Infinity;
}

/**
 * How urgent a reorder is, measured against how long a new purchase takes to
 * arrive: out of stock, or out before half the lead time → CRITICAL; out
 * before a new purchase could arrive → WARNING.
 */
export function stockSeverity(available: number, daysLeft: number, restockLeadDays: number): StockSeverity {
  if (available <= 0) return "CRITICAL";
  if (daysLeft <= restockLeadDays / 2) return "CRITICAL";
  if (daysLeft <= restockLeadDays) return "WARNING";
  return "INFO";
}

/**
 * ABC class from the share of revenue earned by products ranked above this one.
 * Using the share *before* the product (not after) keeps the top seller in A
 * even when it alone makes almost all the revenue.
 */
export function abcCategory(cumulativeBeforePct: number): "A" | "B" | "C" {
  if (cumulativeBeforePct < 80) return "A";
  if (cumulativeBeforePct < 95) return "B";
  return "C";
}
