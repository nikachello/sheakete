// A courier's running account with us. Pure functions: no database.
//
//   balance = cash they collected for us
//           − their charges (delivery, extras, refusal/return fees)
//           − money they transferred to us
//           + money we paid them (e.g. their invoice)
//
// Positive = the courier owes us. It works whatever their billing style:
// fees kept out of transfers, invoiced separately, or a mix — when everything
// is settled the balance is 0, and anything else is a real difference.
// Charges use the same functions as profit, so the two can never disagree.

import { failedDeliveryCost, orderGrossRevenue, type OrderMoneyFields } from "./order-financials";

export type LedgerOrder = OrderMoneyFields & { status: string; returnFee: number };

/** Stages where the courier is done with the parcel and money is due. */
export const SETTLEABLE_STAGES = ["DELIVERED", "REFUSED", "RETURNED"] as const;

const round = (n: number) => Math.round(n * 100) / 100;

/** Cash the courier took from the customer (a returned order's refund is paid by us, not them). */
export function courierCollected(o: LedgerOrder): number {
  return o.status === "DELIVERED" || o.status === "RETURNED" ? orderGrossRevenue(o) : 0;
}

/** What the courier charges for this parcel. */
export function courierCharges(o: LedgerOrder): number {
  if (o.status === "DELIVERED") return o.shippingFee + o.additionalCosts;
  return failedDeliveryCost(o);
}

/** What a transfer covering this order should contain. Negative = it reduces the transfer. */
export function expectedTransfer(o: LedgerOrder, feesDeducted: boolean): number {
  return round(courierCollected(o) - (feesDeducted ? courierCharges(o) : 0));
}

export interface CourierBalance {
  collected: number;
  charges: number;
  received: number;
  paid: number;
  balance: number;
}

export function courierBalance(
  orders: readonly LedgerOrder[],
  settlements: readonly { direction: "FROM_COURIER" | "TO_COURIER"; totalAmount: number }[],
): CourierBalance {
  const collected = orders.reduce((s, o) => s + courierCollected(o), 0);
  const charges = orders.reduce((s, o) => s + courierCharges(o), 0);
  const received = settlements.filter((x) => x.direction === "FROM_COURIER").reduce((s, x) => s + x.totalAmount, 0);
  const paid = settlements.filter((x) => x.direction === "TO_COURIER").reduce((s, x) => s + x.totalAmount, 0);
  return {
    collected: round(collected), charges: round(charges),
    received: round(received), paid: round(paid),
    balance: round(collected - charges - received + paid),
  };
}

// ── One wording for the courier balance, on Today, Courier and Finances ──

export type CourierDebt = "owesUs" | "weOwe" | "even";

/** Who owes whom. Below half a tetri the account is even. */
export function courierDebt(balance: number): CourierDebt {
  return balance > 0.004 ? "owesUs" : balance < -0.004 ? "weOwe" : "even";
}

/** `many` when the figure sums several couriers (Finances). */
export function courierDebtLabel(balance: number, many = false): string {
  const debt = courierDebt(balance);
  if (debt === "even") return "კურიერთან ანგარიში სწორია";
  if (many) return debt === "owesUs" ? "კურიერები გვმართებენ" : "კურიერებს ვმართებთ";
  return debt === "owesUs" ? "კურიერი გვმართებს" : "კურიერს ვმართებთ";
}
