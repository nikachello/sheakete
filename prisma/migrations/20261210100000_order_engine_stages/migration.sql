-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "OrderStatus" ADD VALUE 'CALLBACK';
ALTER TYPE "OrderStatus" ADD VALUE 'REFUSED';

-- DropIndex
DROP INDEX "StockMovement_orderId_type_key";

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "deliveredQuantity" INTEGER,
ADD COLUMN     "previousStatus" "OrderStatus",
ADD COLUMN     "refusedAt" TIMESTAMP(3),
ADD COLUMN     "returnFee" DOUBLE PRECISION NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX "StockMovement_orderId_idx" ON "StockMovement"("orderId");

