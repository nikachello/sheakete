// Units sold: what the customers kept, not how many orders there were.
// One order can hold several units, and a partial delivery keeps only some.

export interface UnitOrder {
  status: string;
  quantity: number;
  /** Partial delivery: units the customer kept (null = all). */
  deliveredQuantity?: number | null;
}

/** Units the customer kept on a delivered order; 0 for anything not delivered. */
export const unitsKept = (o: UnitOrder): number => (o.status === "DELIVERED" ? o.deliveredQuantity ?? o.quantity : 0);

/** Units sold, delivered orders, and the average units per delivered order. */
export function unitTotals(orders: readonly UnitOrder[]): { units: number; delivered: number; perOrder: number | null } {
  let units = 0, delivered = 0;
  for (const o of orders) {
    if (o.status !== "DELIVERED") continue;
    delivered++;
    units += unitsKept(o);
  }
  return { units, delivered, perOrder: delivered > 0 ? units / delivered : null };
}
