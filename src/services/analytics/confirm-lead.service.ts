import { Prisma } from "@prisma-client";
import {
  changeStage,
  StageConflictError,
  StageNotAllowedError,
  type OrderDetailsInput,
} from "@/services/orders/order-engine";

/**
 * Confirms a lead through the order engine. Returns false when it is no longer
 * confirmable (already confirmed, or changed concurrently) instead of throwing,
 * so repeated/bulk confirmations are safe. Other problems (e.g. no stock) throw.
 */
export async function confirmLead(
  tx: Prisma.TransactionClient,
  id: string,
  details?: OrderDetailsInput,
  actor = "admin",
) {
  try {
    await changeStage(tx, id, { to: "CONFIRMED", details }, new Date(), actor);
    return true;
  } catch (error) {
    if (error instanceof StageConflictError || error instanceof StageNotAllowedError) return false;
    throw error;
  }
}
