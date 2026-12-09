// Landed-cost maths for purchase batches. Pure functions: no database.
//
// A batch's extra costs are shared out over its lines:
//   FREIGHT          by weight (units × unit weight) — cargo is charged per kg
//   CUSTOMS / OTHER  by goods value (units × unit price)
// A line's landed unit cost = (its goods value + its share of extras) / units
// that actually arrived, so missing units raise the cost of the ones received.

export type CostKind = "FREIGHT" | "CUSTOMS" | "OTHER";

export interface AllocLine {
  quantity: number;
  unitPrice: number;
  unitWeightKg: number;
  /** Units counted on arrival; null/undefined = all ordered units. */
  receivedQuantity?: number | null;
}

export interface AllocCost {
  kind: CostKind;
  amount: number;
}

export interface AllocResult {
  goods: number;
  extras: number;
  received: number;
  /** null when nothing of this line arrived. */
  landedUnitCost: number | null;
}

const round = (n: number, dp: number) => Math.round(n * 10 ** dp) / 10 ** dp;

/** Shares `total` in proportion to `weights`; equal shares if all weights are 0. */
function share(total: number, weights: number[]): number[] {
  if (!total) return weights.map(() => 0);
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum > 0) return weights.map((w) => (total * w) / sum);
  return weights.map(() => total / (weights.length || 1));
}

export function allocate(lines: readonly AllocLine[], costs: readonly AllocCost[]): AllocResult[] {
  const goods = lines.map((l) => l.quantity * l.unitPrice);
  const weights = lines.map((l) => l.quantity * l.unitWeightKg);
  const units = lines.map((l) => l.quantity);

  const freight = costs.filter((c) => c.kind === "FREIGHT").reduce((s, c) => s + c.amount, 0);
  const byValue = costs.filter((c) => c.kind !== "FREIGHT").reduce((s, c) => s + c.amount, 0);

  // Fallbacks keep the money on the batch: no weights → by value; no value → by units.
  const freightShares = share(freight, weights.some((w) => w > 0) ? weights : goods.some((g) => g > 0) ? goods : units);
  const valueShares = share(byValue, goods.some((g) => g > 0) ? goods : units);

  return lines.map((l, i) => {
    const extras = freightShares[i] + valueShares[i];
    const received = l.receivedQuantity ?? l.quantity;
    return {
      goods: round(goods[i], 2),
      extras: round(extras, 2),
      received,
      landedUnitCost: received > 0 ? round((goods[i] + extras) / received, 4) : null,
    };
  });
}

/** Moving weighted average after `qty` units arrive at `unitCost`. */
export function averageAfterReceipt(avg: number | null, onHand: number, unitCost: number, qty: number): number {
  // Unknown or nothing on hand: the old average carries no information.
  if (avg == null || onHand <= 0) return round(unitCost, 4);
  return round((avg * onHand + unitCost * qty) / (onHand + qty), 4);
}

/**
 * Takes a received batch back out at the cost it went in with: the stock's
 * total value drops by exactly what the batch added. With no sales in between
 * this restores the previous average exactly; if units sold meanwhile, they
 * were costed at the mixed average, and the rest keeps the remaining value.
 */
export function averageAfterRemoval(avg: number | null, onHand: number, unitCost: number, qty: number): number | null {
  const left = onHand - qty;
  if (avg == null || left <= 0) return avg; // nothing left to value
  const value = avg * onHand - unitCost * qty;
  return value > 0 ? round(value / left, 4) : avg;
}

export interface PurchaseTotals {
  goods: number;
  extras: number;
  total: number;
  paid: number;
  outstanding: number;
}

export function purchaseTotals(
  lines: readonly { quantity: number; unitPrice: number }[],
  costs: readonly { amount: number }[],
  payments: readonly { amount: number }[],
): PurchaseTotals {
  const goods = lines.reduce((s, l) => s + l.quantity * l.unitPrice, 0);
  const extras = costs.reduce((s, c) => s + c.amount, 0);
  const paid = payments.reduce((s, p) => s + p.amount, 0);
  const total = goods + extras;
  return {
    goods: round(goods, 2), extras: round(extras, 2), total: round(total, 2),
    paid: round(paid, 2), outstanding: round(total - paid, 2),
  };
}
