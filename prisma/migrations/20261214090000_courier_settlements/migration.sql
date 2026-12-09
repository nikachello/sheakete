-- Phase 3.2: couriers and settlements (money that actually moved, either way).

-- CreateEnum
CREATE TYPE "SettlementDirection" AS ENUM ('FROM_COURIER', 'TO_COURIER');

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "courierId" TEXT;

-- AlterTable
ALTER TABLE "Remittance" ADD COLUMN     "courierId" TEXT,
ADD COLUMN     "direction" "SettlementDirection" NOT NULL DEFAULT 'FROM_COURIER',
ADD COLUMN     "feesDeducted" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "Courier" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "deductsFees" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "Courier_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Order_courierId_idx" ON "Order"("courierId");

-- CreateIndex
CREATE INDEX "Remittance_courierId_idx" ON "Remittance"("courierId");

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_courierId_fkey" FOREIGN KEY ("courierId") REFERENCES "Courier"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Remittance" ADD CONSTRAINT "Remittance_courierId_fkey" FOREIGN KEY ("courierId") REFERENCES "Courier"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Data: the courier used so far becomes the default; everything already
-- handed to a courier, and every past remittance, belongs to it.
INSERT INTO "Courier" ("id", "name", "isDefault", "deductsFees")
VALUES (gen_random_uuid()::text, 'მთავარი კურიერი', true, true);

UPDATE "Order" SET "courierId" = (SELECT "id" FROM "Courier" WHERE "isDefault" LIMIT 1)
WHERE "status" IN ('SHIPPED', 'DELIVERED', 'REFUSED', 'RETURNED');

UPDATE "Remittance" SET "courierId" = (SELECT "id" FROM "Courier" WHERE "isDefault" LIMIT 1);
