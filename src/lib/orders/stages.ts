import type { OrderStatus } from "@prisma-client";

// Single source of truth for order stages: labels, colours and allowed moves.
// Client-safe (no server imports). Side effects live in the order engine.

export const LEAD_STAGES: readonly OrderStatus[] = ["PENDING", "NO_ANSWER", "CALLBACK"];
export const ORDER_STAGES: readonly OrderStatus[] = ["CONFIRMED", "SHIPPED", "DELIVERED", "REFUSED", "RETURNED"];

/** Forward moves a person can make from each stage. Undo is separate (one step back). */
export const NEXT_STAGES: Record<OrderStatus, readonly OrderStatus[]> = {
  PENDING: ["NO_ANSWER", "CALLBACK", "CONFIRMED", "CANCELLED"],
  NO_ANSWER: ["NO_ANSWER", "CALLBACK", "CONFIRMED", "CANCELLED"], // NO_ANSWER → NO_ANSWER = another unanswered try
  CALLBACK: ["CALLBACK", "NO_ANSWER", "CONFIRMED", "CANCELLED"], // CALLBACK → CALLBACK = reschedule
  CONFIRMED: ["SHIPPED", "CANCELLED"],
  SHIPPED: ["DELIVERED", "REFUSED"],
  DELIVERED: ["RETURNED"],
  REFUSED: [],
  RETURNED: [],
  CANCELLED: [],
};

export const STAGE_LABELS: Record<OrderStatus, string> = {
  PENDING: "ახალი",
  NO_ANSWER: "არ უპასუხა",
  CALLBACK: "გადარეკვა",
  CANCELLED: "გაუქმებული",
  CONFIRMED: "დადასტურებული",
  SHIPPED: "გაგზავნილი",
  DELIVERED: "მიტანილი",
  REFUSED: "უარი ადგილზე",
  RETURNED: "დაბრუნებული",
};

/** Tailwind classes for stage badges. */
export const STAGE_COLORS: Record<OrderStatus, string> = {
  PENDING: "bg-sky-500",
  NO_ANSWER: "bg-amber-500",
  CALLBACK: "bg-violet-500",
  CANCELLED: "bg-gray-500",
  CONFIRMED: "bg-blue-600",
  SHIPPED: "bg-orange-500",
  DELIVERED: "bg-green-600",
  REFUSED: "bg-red-500",
  RETURNED: "bg-red-700",
};

export function isLeadStage(stage: OrderStatus): boolean {
  return LEAD_STAGES.includes(stage);
}

export function canMove(from: OrderStatus, to: OrderStatus): boolean {
  return NEXT_STAGES[from].includes(to);
}

/** Moves that need extra input before they can be applied. */
export function stageNeedsInput(to: OrderStatus): boolean {
  return to === "CALLBACK" || to === "DELIVERED" || to === "REFUSED" || to === "CONFIRMED";
}
