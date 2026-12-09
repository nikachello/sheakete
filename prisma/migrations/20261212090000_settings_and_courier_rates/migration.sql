-- Step 1.3: shop settings, courier price grid, courier places, product weights.

-- CreateEnum
CREATE TYPE "CourierZone" AS ENUM ('SAME_CITY', 'LOCAL_VILLAGE', 'OTHER_CITY', 'OTHER_VILLAGE', 'MOUNTAIN_CITY', 'MOUNTAIN_VILLAGE');

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "courierLocationId" TEXT,
ADD COLUMN     "expressDelivery" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "parcelWeightKg" DOUBLE PRECISION;

-- CreateTable
CREATE TABLE "Setting" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Setting_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "CourierRate" (
    "id" TEXT NOT NULL,
    "zone" "CourierZone" NOT NULL,
    "maxWeightKg" DOUBLE PRECISION NOT NULL,
    "standardFee" DOUBLE PRECISION NOT NULL,
    "expressFee" DOUBLE PRECISION NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CourierRate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CourierLocation" (
    "id" TEXT NOT NULL,
    "municipality" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "districtType" INTEGER NOT NULL,
    "expressSupported" BOOLEAN NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "syncedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CourierLocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductWeight" (
    "productId" TEXT NOT NULL,
    "weightKg" DOUBLE PRECISION NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProductWeight_pkey" PRIMARY KEY ("productId")
);

-- CreateIndex
CREATE UNIQUE INDEX "CourierRate_zone_maxWeightKg_key" ON "CourierRate"("zone", "maxWeightKg");

-- CreateIndex
CREATE INDEX "CourierLocation_name_idx" ON "CourierLocation"("name");

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_courierLocationId_fkey" FOREIGN KEY ("courierLocationId") REFERENCES "CourierLocation"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Seed: the courier's current price grid (GEL). Brackets: 0.1-3.5, 3.5-7, 7-10, 10-15 kg.
-- Editable afterwards under Settings.
INSERT INTO "CourierRate" ("id", "zone", "maxWeightKg", "standardFee", "expressFee", "updatedAt")
SELECT gen_random_uuid()::text, v.zone::"CourierZone", v.max_kg, v.standard_fee, v.express_fee, NOW()
FROM (VALUES
  ('SAME_CITY',         3.5,  5,  6), ('SAME_CITY',         7,  8,  9), ('SAME_CITY',         10, 10, 12), ('SAME_CITY',         15, 13, 14),
  ('LOCAL_VILLAGE',     3.5,  8,  9), ('LOCAL_VILLAGE',     7, 10, 12), ('LOCAL_VILLAGE',     10, 15, 18), ('LOCAL_VILLAGE',     15, 18, 20),
  ('OTHER_CITY',        3.5, 10, 10), ('OTHER_CITY',        7, 12, 12), ('OTHER_CITY',        10, 15, 15), ('OTHER_CITY',        15, 19, 19),
  ('OTHER_VILLAGE',     3.5, 13, 13), ('OTHER_VILLAGE',     7, 15, 15), ('OTHER_VILLAGE',     10, 20, 20), ('OTHER_VILLAGE',     15, 24, 24),
  ('MOUNTAIN_CITY',     3.5, 13, 13), ('MOUNTAIN_CITY',     7, 17, 17), ('MOUNTAIN_CITY',     10, 22, 22), ('MOUNTAIN_CITY',     15, 25, 25),
  ('MOUNTAIN_VILLAGE',  3.5, 15, 15), ('MOUNTAIN_VILLAGE',  7, 20, 20), ('MOUNTAIN_VILLAGE',  10, 25, 25), ('MOUNTAIN_VILLAGE',  15, 28, 28)
) AS v(zone, max_kg, standard_fee, express_fee);