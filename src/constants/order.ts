import { PaymentStatus } from "@prisma-client";

// Stage labels live with the stage rules.
export { STAGE_LABELS as ORDER_STATUS_LABELS } from "@/lib/orders/stages";

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  AWAITING_COLLECTION: "ასაღები",
  COLLECTED: "აღებული",
  SETTLED: "ჩარიცხული",
  REFUNDED: "დაბრუნებული",
} as const;
