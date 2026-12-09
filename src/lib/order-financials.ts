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

export function orderProductCost(o: Pick<OrderMoneyFields, "productCost" | "quantity">): number {
  return o.productCost * o.quantity;
}

/** Product cost + shipping + additional costs. */
export function orderTotalCost(o: OrderMoneyFields): number {
  return orderProductCost(o) + o.shippingFee + o.additionalCosts;
}

export function orderProfit(o: OrderMoneyFields): number {
  return orderGrossRevenue(o) - orderTotalCost(o);
}
