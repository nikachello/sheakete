import { cache } from "react";
import type { Prisma } from "@prisma-client";
import { prisma } from "@/lib/prisma";
import { parseBlocklist, withBlocked, withoutBlocked, type BlockedCustomer } from "@/lib/blocklist";

// One row in the Setting table. The key is not a shop setting (it is not in
// settingsSchema), so the settings form never reads or overwrites it.
const KEY = "blockedCustomers";

export const getBlocklist = cache(async (): Promise<BlockedCustomer[]> => {
  const row = await prisma.setting.findUnique({ where: { key: KEY } });
  return parseBlocklist(row?.value);
});

async function change(next: (list: BlockedCustomer[]) => BlockedCustomer[]) {
  await prisma.$transaction(async (tx) => {
    const row = await tx.setting.findUnique({ where: { key: KEY } });
    const value = next(parseBlocklist(row?.value)) as unknown as Prisma.InputJsonValue;
    await tx.setting.upsert({ where: { key: KEY }, create: { key: KEY, value }, update: { value } });
  });
}

export const blockPhone = (phone: string, note: string, now = new Date()) => change((l) => withBlocked(l, phone, note, now));
export const unblockPhone = (phone: string) => change((l) => withoutBlocked(l, phone));
