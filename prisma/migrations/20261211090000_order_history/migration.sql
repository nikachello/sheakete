-- Step 1.2: append-only order history.

-- CreateEnum
CREATE TYPE "OrderEventKind" AS ENUM ('CREATED', 'STAGE_CHANGED', 'STAGE_UNDONE', 'EDITED', 'SETTLED');

-- CreateTable
CREATE TABLE "OrderEvent" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "kind" "OrderEventKind" NOT NULL,
    "fromStatus" "OrderStatus",
    "toStatus" "OrderStatus",
    "actor" TEXT NOT NULL,
    "summary" TEXT,
    "data" JSONB,

    CONSTRAINT "OrderEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OrderEvent_orderId_createdAt_idx" ON "OrderEvent"("orderId", "createdAt");

-- AddForeignKey
ALTER TABLE "OrderEvent" ADD CONSTRAINT "OrderEvent_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill: rebuild what history we can from timestamps already stored on
-- each order. Intermediate steps (no answer, shipped, ...) were never
-- timestamped, so they cannot be recovered. Rows are marked backfilled.

-- 1. Creation (site leads carry a submissionId; the rest were entered by hand).
INSERT INTO "OrderEvent" ("id", "orderId", "createdAt", "kind", "toStatus", "actor", "summary", "data")
SELECT gen_random_uuid()::text, o."id", o."createdAt", 'CREATED',
       CASE WHEN o."submissionId" IS NOT NULL OR o."status" IN ('PENDING', 'NO_ANSWER', 'CALLBACK')
            THEN 'PENDING'::"OrderStatus" ELSE 'CONFIRMED'::"OrderStatus" END,
       CASE WHEN o."submissionId" IS NOT NULL THEN 'website' ELSE 'admin' END,
       NULL, '{"backfilled": true}'::jsonb
FROM "Order" o;

-- 2. Delivery (kept for returned orders too: they were delivered first).
INSERT INTO "OrderEvent" ("id", "orderId", "createdAt", "kind", "fromStatus", "toStatus", "actor", "data")
SELECT gen_random_uuid()::text, o."id", o."deliveredAt", 'STAGE_CHANGED', 'SHIPPED', 'DELIVERED', 'system', '{"backfilled": true}'::jsonb
FROM "Order" o
WHERE o."deliveredAt" IS NOT NULL AND o."status" IN ('DELIVERED', 'RETURNED');

-- 3. Refused at the door.
INSERT INTO "OrderEvent" ("id", "orderId", "createdAt", "kind", "fromStatus", "toStatus", "actor", "data")
SELECT gen_random_uuid()::text, o."id", o."refusedAt", 'STAGE_CHANGED', 'SHIPPED', 'REFUSED', 'system', '{"backfilled": true}'::jsonb
FROM "Order" o
WHERE o."refusedAt" IS NOT NULL AND o."status" = 'REFUSED';

-- 4. Returned after delivery.
INSERT INTO "OrderEvent" ("id", "orderId", "createdAt", "kind", "fromStatus", "toStatus", "actor", "data")
SELECT gen_random_uuid()::text, o."id", o."returnedAt", 'STAGE_CHANGED', 'DELIVERED', 'RETURNED', 'system', '{"backfilled": true}'::jsonb
FROM "Order" o
WHERE o."returnedAt" IS NOT NULL AND o."status" = 'RETURNED';

-- 5. Courier remittance.
INSERT INTO "OrderEvent" ("id", "orderId", "createdAt", "kind", "actor", "data")
SELECT gen_random_uuid()::text, o."id", r."createdAt", 'SETTLED', 'system',
       jsonb_build_object('backfilled', true, 'remittanceId', r."id")
FROM "Order" o
JOIN "Remittance" r ON r."id" = o."remittanceId";