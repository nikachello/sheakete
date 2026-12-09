export interface OrderFinancials {
  revenue: number;
  cogs: number;
  productCost: number;
  shippingFee: number;
  additionalCosts: number;
  grossProfit: number;
  grossMargin: number;
}

/** One product's result in a period (delivered + came-back parcels). */
export interface ProductResult {
  productId: string | null;
  title: string;
  delivered: number;
  failed: number;
  /** Units the customers kept. */
  units: number;
  revenue: number;
  productCost: number;
  /** Courier fees + extra costs on delivered parcels. */
  deliveryCosts: number;
  /** Courier fees on refused / returned parcels. */
  failedCosts: number;
  profit: number;
}

export interface PeriodFinancials {
  totalRevenue: number;
  /** productCosts + deliveryCosts + extraCosts. */
  totalCOGS: number;
  productCosts: number;
  /** Courier fees on delivered orders. */
  deliveryCosts: number;
  /** Extra per-order costs (packaging etc.) on delivered orders. */
  extraCosts: number;
  /** Courier fees and lost delivery costs on refused / returned parcels. */
  failedDeliveryCosts: number;
  failedDeliveryCount: number;
  refusedCount: number;
  returnedCount: number;
  /** delivered / (delivered + refused + returned), by outcome date; null if none. */
  deliveryRate: number | null;
  grossProfit: number;
  grossMargin: number;
  marketingExpenses: number;
  operatingExpenses: number;
  totalOpEx: number;
  /** Accrued turnover tax (0 when the rate setting is 0). */
  turnoverTax: number;
  turnoverTaxRate: number;
  netProfit: number;
  netMargin: number;
  /** Revenue per lari of marketing. */
  roas: number;
  /** ROAS at which ads eat exactly the profit before ads (fixed costs aside). */
  breakEvenRoas: number | null;
  /** Profit before ads (gross − turnover tax) per lari of marketing. */
  profitPerAdLari: number | null;
  /** Marketing ÷ delivered orders. */
  adCostPerDelivered: number | null;
  /** Net profit ÷ delivered orders. */
  netProfitPerDelivered: number | null;
  orderCount: number;
  averageOrderValue: number;
  products: ProductResult[];
}

export interface FounderLoanSummary {
  totalOwed: number;
  totalRepaid: number;
  currentBalance: number;
  unpaidExpenses: Array<{
    id: string;
    expenseId: string;
    amount: number;
    description: string;
    type: string;
    createdAt: Date;
  }>;
}

export interface BankReconciliation {
  calculated: number;
  expected: number;
  discrepancy: number;
  isBalanced: boolean;
  breakdown: {
    remittances: number;
    expenses: number;
    founderRepayments: number;
    customerRefunds: number;
    purchasePayments: number;
    courierPayments: number;
  };
}
