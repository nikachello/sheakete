import type { PaymentStatus } from "@prisma-client";

/** Georgian names for payment states, as shown in tables and filters. */
export const PAYMENT_LABELS: Record<PaymentStatus, string> = {
  AWAITING_COLLECTION: "ასაღები",
  COLLECTED: "კურიერმა აიღო",
  SETTLED: "ჩაგვერიცხა",
  REFUNDED: "დაბრუნდა",
};
