// Single source of truth for per-order money math. Field meanings:
//   expectedPrice   – full order/bundle total the customer agreed to pay
//   cashCollected   – what the courier actually collected from the customer (gross)
//   actualPaidPrice – what the courier remits to us: collected − shipping − additional (net)
//   productCost     – cost of ONE unit
export interface OrderMoneyFields {
  expectedPrice: number;
  cashCollected: number | null;
  actualPaidPrice: number | null;
  productCost: number;
  quantity: number;
  /** Units the customer kept on a partial delivery; null = all of them. */
  deliveredQuantity?: number | null;
  shippingFee: number;
  additionalCosts: number;
}

/** Gross revenue: what the customer paid (or will pay). */
export function orderGrossRevenue(o: OrderMoneyFields): number {
  if (o.cashCollected != null) return o.cashCollected;
  // Legacy rows stored only the net remitted amount.
  if (o.actualPaidPrice != null) return o.actualPaidPrice + o.shippingFee + o.additionalCosts;
  return o.expectedPrice;
}

/** Cost of the units the customer kept (partial deliveries send the rest back to stock). */
export function orderProductCost(
  o: Pick<OrderMoneyFields, "productCost" | "quantity" | "deliveredQuantity">,
): number {
  return o.productCost * (o.deliveredQuantity ?? o.quantity);
}

/**
 * Money lost on a parcel that came back: refused at the door costs the courier's
 * refusal fee; a delivered-then-returned order also loses the original delivery costs.
 */
export function failedDeliveryCost(
  o: Pick<OrderMoneyFields, "shippingFee" | "additionalCosts"> & { status: string; returnFee: number },
): number {
  if (o.status === "REFUSED") return o.returnFee;
  if (o.status === "RETURNED") return o.shippingFee + o.additionalCosts + o.returnFee;
  return 0;
}

/** Product cost + shipping + additional costs. */
export function orderTotalCost(o: OrderMoneyFields): number {
  return orderProductCost(o) + o.shippingFee + o.additionalCosts;
}

export function orderProfit(o: OrderMoneyFields): number {
  return orderGrossRevenue(o) - orderTotalCost(o);
}
