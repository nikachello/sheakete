// A customer is a phone number: there are no accounts, and names are typed
// differently every time. Pure helpers, no database.

/** The 9 digits that identify a Georgian mobile, however it was typed ("+995 555 12 34 56", "555123456"). */
export function phoneKey(phone: string | null | undefined): string | null {
  const digits = (phone ?? "").replace(/\D/g, "").replace(/^00/, "");
  const local = digits.startsWith("995") && digits.length > 9 ? digits.slice(3) : digits;
  return local.length >= 6 ? local.slice(-9) : null;
}

export interface CustomerOrder {
  status: string;
  createdAt: Date;
  /** Money the customer paid on a delivered order. */
  paid: number;
  /** Courier fees lost when the parcel came back. */
  lost: number;
}

export type CustomerStanding = "new" | "good" | "mixed" | "risky";

export interface CustomerSummary {
  orders: number;
  delivered: number;
  /** Refused at the door or returned. */
  failed: number;
  cancelled: number;
  /** Still a lead, confirmed or on the way. */
  open: number;
  spent: number;
  lost: number;
  /** Failed parcels out of parcels that reached an outcome, in percent; null before the first outcome. */
  refusalRate: number | null;
  first: Date | null;
  last: Date | null;
  standing: CustomerStanding;
}

const FAILED = new Set(["REFUSED", "RETURNED"]);

/**
 * What this number has done so far. "risky": two or more parcels came back,
 * or the only parcels sent came back. "good": at least one delivered, none back.
 */
export function customerSummary(orders: readonly CustomerOrder[]): CustomerSummary {
  let delivered = 0, failed = 0, cancelled = 0, spent = 0, lost = 0;
  let first: Date | null = null, last: Date | null = null;
  for (const o of orders) {
    if (o.status === "DELIVERED") { delivered++; spent += o.paid; }
    else if (FAILED.has(o.status)) { failed++; lost += o.lost; }
    else if (o.status === "CANCELLED") cancelled++;
    if (!first || o.createdAt < first) first = o.createdAt;
    if (!last || o.createdAt > last) last = o.createdAt;
  }
  const outcomes = delivered + failed;
  const standing: CustomerStanding =
    outcomes === 0 ? "new"
    : failed === 0 ? "good"
    : failed >= 2 || delivered === 0 ? "risky"
    : "mixed";
  return {
    orders: orders.length, delivered, failed, cancelled,
    open: orders.length - delivered - failed - cancelled,
    spent, lost, refusalRate: outcomes > 0 ? (failed / outcomes) * 100 : null,
    first, last, standing,
  };
}

export const STANDING_LABELS: Record<CustomerStanding, string> = {
  new: "ახალი მყიდველი",
  good: "სანდო მყიდველი",
  mixed: "ერთხელ უარი თქვა",
  risky: "რისკიანი: ამანათები უკან ბრუნდება",
};
