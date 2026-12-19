"use server";

import { revalidatePath } from "next/cache";
import z from "zod";
import { requireAdmin } from "@/lib/admin-auth";
import { phoneKey } from "@/lib/customers";
import { blockPhone, unblockPhone } from "@/services/customers/blocklist.service";

type Result = { success: true } | { success: false; error: string };

function revalidate() {
  for (const p of ["/admin/leads", "/admin/calls", "/admin/orders", "/admin/today"]) revalidatePath(p);
  revalidatePath("/admin/customers", "layout");
}

/** Put a phone number on the blacklist, with why. */
export async function blockCustomer(phone: unknown, note: unknown): Promise<Result> {
  try {
    await requireAdmin();
    const p = z.string().max(30).parse(phone);
    if (!phoneKey(p)) return { success: false, error: "ტელეფონის ნომერი არასწორია" };
    await blockPhone(p, z.string().max(300).parse(note ?? ""));
    revalidate();
    return { success: true };
  } catch (error) {
    console.error("Failed to block customer:", error);
    return { success: false, error: "შავ სიაში დამატება ვერ მოხერხდა" };
  }
}

export async function unblockCustomer(phone: unknown): Promise<Result> {
  try {
    await requireAdmin();
    await unblockPhone(z.string().max(30).parse(phone));
    revalidate();
    return { success: true };
  } catch (error) {
    console.error("Failed to unblock customer:", error);
    return { success: false, error: "შავი სიიდან ამოღება ვერ მოხერხდა" };
  }
}
