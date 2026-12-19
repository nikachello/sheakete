"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAccess } from "@/lib/admin-auth";
import { audit } from "@/services/staff/audit.service";
import {
  addPayment,
  deletePayment,
  deletePurchase,
  PurchaseError,
  receivePurchase,
  savePurchase,
  setInTransit,
  undoReceive,
} from "@/services/purchases/purchase.service";
import {
  purchasePaymentSchema,
  purchaseSchema,
  receiveSchema,
} from "@/validations/purchase.validation";

type Result = { success: true } | { success: false; error: string };

const id = z.string().uuid();

function revalidatePurchases() {
  revalidatePath("/admin/purchases");
  revalidatePath("/admin/stocks");
  revalidatePath("/admin/finances");
  revalidatePath("/admin/expenses");
}

/** `what` is the audit line, written only when the action went through. */
async function run(what: string, action: () => Promise<unknown>, fallback: string): Promise<Result> {
  try {
    const viewer = await requireAccess("purchases");
    await action();
    await audit(viewer, what);
    revalidatePurchases();
    return { success: true };
  } catch (error) {
    console.error(fallback, error);
    if (error instanceof z.ZodError) return { success: false, error: error.issues[0]?.message || "არასწორი მონაცემები" };
    if (error instanceof PurchaseError) return { success: false, error: error.message };
    return { success: false, error: fallback };
  }
}

export async function savePurchaseAction(raw: unknown, purchaseId?: string) {
  return run(purchaseId ? "შეცვალა შესყიდვა" : "დაამატა შესყიდვა", async () => {
    if (purchaseId) id.parse(purchaseId);
    await savePurchase(purchaseSchema.parse(raw), purchaseId);
  }, "შესყიდვა ვერ შეინახა");
}

export async function setPurchaseInTransit(purchaseId: string, inTransit: boolean) {
  return run(inTransit ? "შესყიდვა მონიშნა გზაში" : "შესყიდვას მოხსნა გზაში ნიშანი", () => setInTransit(id.parse(purchaseId), inTransit), "სტატუსი ვერ შეიცვალა");
}

export async function deletePurchaseAction(purchaseId: string) {
  return run("წაშალა შესყიდვა", () => deletePurchase(id.parse(purchaseId)), "შესყიდვა ვერ წაიშალა");
}

export async function receivePurchaseAction(purchaseId: string, raw: unknown) {
  return run("მიიღო შესყიდვა მარაგში", async () => {
    const input = receiveSchema.parse(raw);
    await receivePurchase(id.parse(purchaseId), input.received, input.receivedAt);
  }, "მიღება ვერ მოხერხდა");
}

export async function undoReceiveAction(purchaseId: string) {
  return run("გააუქმა შესყიდვის მიღება", () => undoReceive(id.parse(purchaseId)), "მიღების გაუქმება ვერ მოხერხდა");
}

export async function addPurchasePayment(purchaseId: string, raw: unknown) {
  return run("დაამატა შესყიდვის გადახდა", async () => addPayment(id.parse(purchaseId), purchasePaymentSchema.parse(raw)), "გადახდა ვერ შეინახა");
}

export async function deletePurchasePayment(paymentId: string) {
  return run("წაშალა შესყიდვის გადახდა", () => deletePayment(id.parse(paymentId)), "გადახდა ვერ წაიშალა");
}
