-- AlterTable
ALTER TABLE "Order" ADD COLUMN "deliveredAt" TIMESTAMP(3);

-- Backfill: the true delivery time was never stored. "updatedAt" is the best
-- available approximation (for orders already remitted it is the remittance time).
UPDATE "Order"
SET "deliveredAt" = "updatedAt"
WHERE "status" = 'DELIVERED'
   OR ("status" = 'RETURNED' AND "cashCollected" IS NOT NULL);

-- CreateIndex
CREATE INDEX "Order_deliveredAt_idx" ON "Order"("deliveredAt");

-- Refunds: link a bank OUT transaction to the returned order it refunds
ALTER TABLE "BankTransaction" ADD COLUMN "orderId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "BankTransaction_orderId_key" ON "BankTransaction"("orderId");

-- AddForeignKey
ALTER TABLE "BankTransaction" ADD CONSTRAINT "BankTransaction_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;
