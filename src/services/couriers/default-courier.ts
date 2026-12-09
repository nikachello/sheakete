import type { Prisma } from "@prisma-client";

/** The default courier; created on first use so shipped orders always have one. */
export async function defaultCourierId(tx: Prisma.TransactionClient): Promise<string> {
  const found = await tx.courier.findFirst({ where: { isDefault: true }, select: { id: true } })
    ?? await tx.courier.findFirst({ where: { active: true }, orderBy: { createdAt: "asc" }, select: { id: true } });
  if (found) return found.id;
  const created = await tx.courier.create({ data: { name: "მთავარი კურიერი", isDefault: true } });
  return created.id;
}
