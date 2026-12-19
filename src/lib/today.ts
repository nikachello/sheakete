// Today screen: pure classification of already-loaded rows (no database), so
// the "what is late / what is owed" rules are testable on their own.
import { daysBetween, hoursBetween } from "@/lib/time";

export interface TodayThresholds {
  callWithinMinutes: number;
  shipWithinHours: number;
  transitAlertDays: number;
  remittanceAlertDays: number;
}

type WithAge<T> = T & { since: Date; late: boolean };

/** Confirmed orders, oldest first, flagged when waiting longer than allowed. */
export function classifyToShip<T extends { id: string; updatedAt: Date }>(
  orders: readonly T[],
  confirmedAt: ReadonlyMap<string, Date>,
  t: TodayThresholds,
  now: Date,
): WithAge<T>[] {
  return orders
    .map((o) => {
      const since = confirmedAt.get(o.id) ?? o.updatedAt;
      return { ...o, since, late: hoursBetween(since, now) > t.shipWithinHours };
    })
    .sort((a, b) => a.since.getTime() - b.since.getTime());
}

/** Parcels with the courier, oldest first, flagged when out too long. */
export function classifyInTransit<T extends { id: string; updatedAt: Date }>(
  orders: readonly T[],
  shippedAt: ReadonlyMap<string, Date>,
  t: TodayThresholds,
  now: Date,
): WithAge<T>[] {
  return orders
    .map((o) => {
      const since = shippedAt.get(o.id) ?? o.updatedAt;
      return { ...o, since, late: daysBetween(since, now) > t.transitAlertDays };
    })
    .sort((a, b) => a.since.getTime() - b.since.getTime());
}

/** A new lead nobody has called yet, waiting longer than allowed. */
export function leadWaitingTooLong(createdAt: Date, t: TodayThresholds, now: Date): boolean {
  return hoursBetween(createdAt, now) * 60 > t.callWithinMinutes;
}

/** Units to pack per product, most first. */
export function packingList(orders: readonly { productTitle: string | null; quantity: number }[]) {
  const units = new Map<string, number>();
  for (const o of orders) {
    const title = o.productTitle?.trim() || "უცნობი პროდუქტი";
    units.set(title, (units.get(title) ?? 0) + o.quantity);
  }
  return [...units].map(([title, count]) => ({ title, units: count })).sort((a, b) => b.units - a.units);
}

export interface CourierOwes {
  /** The couriers' account balance: positive = they owe us, negative = we owe them. */
  amount: number;
  /** Delivered / refused / returned orders not in any transfer yet. */
  count: number;
  overdueAmount: number;
  overdueCount: number;
  oldestDeliveredAt: Date | null;
}

/**
 * Money the couriers hold for us. The amount is the courier account balance
 * (the same number the courier page shows), so the two screens can't disagree.
 * "Overdue" looks at unsettled orders whose net (cash − courier fees) is in our
 * favour and that are older than the remittance threshold.
 */
export function courierOwes(
  balance: number,
  unsettled: readonly { net: number; outcomeAt: Date }[],
  t: TodayThresholds,
  now: Date,
): CourierOwes {
  let overdueAmount = 0, overdueCount = 0;
  let oldest: Date | null = null;
  for (const r of unsettled) {
    if (r.net <= 0) continue;
    if (!oldest || r.outcomeAt < oldest) oldest = r.outcomeAt;
    if (daysBetween(r.outcomeAt, now) > t.remittanceAlertDays) {
      overdueAmount += r.net;
      overdueCount++;
    }
  }
  const round = (n: number) => Math.round(n * 100) / 100;
  return { amount: round(balance), count: unsettled.length, overdueAmount: round(overdueAmount), overdueCount, oldestDeliveredAt: oldest };
}

/** "3 სთ" / "2 დღე" — short Georgian age label. */
export function ageLabel(since: Date, now: Date): string {
  const h = hoursBetween(since, now);
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} წთ`;
  if (h < 24) return `${Math.floor(h)} სთ`;
  return `${Math.floor(h / 24)} დღე`;
}
