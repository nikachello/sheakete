// "Can we pay for the next purchase, and how long does the cash last?"
// Pure arithmetic over numbers the finance report already has.

export type ReorderVerdict = "now" | "after-couriers" | "short";

export interface CashPlan {
  /** Bank minus what must be paid soon (suppliers, turnover tax). The founder loan is not counted as due. */
  freeCash: number;
  /** Days the free cash covers ads and running costs at the current daily spend (null when nothing is spent). */
  runwayDays: number | null;
  /** The last purchase's total, as an estimate of the next one (null when there was none). */
  reorderCost: number | null;
  verdict: ReorderVerdict | null;
  /** How much is missing even after the couriers pay what they hold. */
  shortfall: number;
}

export function cashPlan(input: {
  bank: number;
  owedToSuppliers: number;
  taxOwed: number | null;
  expectedFromCouriers: number;
  dailySpend: number;
  reorderCost: number | null;
}): CashPlan {
  const freeCash = input.bank - input.owedToSuppliers - (input.taxOwed ?? 0);
  const runwayDays = input.dailySpend > 0 ? Math.max(0, freeCash) / input.dailySpend : null;
  const cost = input.reorderCost;
  if (cost == null || cost <= 0) return { freeCash, runwayDays, reorderCost: null, verdict: null, shortfall: 0 };

  const afterCouriers = freeCash + Math.max(0, input.expectedFromCouriers);
  const verdict: ReorderVerdict = freeCash >= cost ? "now" : afterCouriers >= cost ? "after-couriers" : "short";
  return { freeCash, runwayDays, reorderCost: cost, verdict, shortfall: verdict === "short" ? cost - afterCouriers : 0 };
}

/** Ad spend per lead and per confirmed order (null when there is nothing to divide by). */
export function acquisitionCosts(marketing: number, leads: number, confirmed: number) {
  return {
    costPerLead: leads > 0 && marketing > 0 ? marketing / leads : null,
    costPerConfirmed: confirmed > 0 && marketing > 0 ? marketing / confirmed : null,
  };
}
