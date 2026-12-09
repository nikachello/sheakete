-- Data backfill for the order engine. Separate migration: PostgreSQL cannot use
-- enum values added in the same transaction.

-- 1) Old "returned" orders that were never paid were refused at the door.
UPDATE "Order"
SET "status" = 'REFUSED',
    "refusedAt" = COALESCE("returnedAt", "updatedAt"),
    "returnedAt" = NULL
WHERE "status" = 'RETURNED'
  AND "cashCollected" IS NULL
  AND "actualPaidPrice" IS NULL;

-- 2) Release reservations leaked by cancelled orders (old bug: cancelling never
--    released stock). Decrement Stock first, then record the release movement.
WITH leaked AS (
  SELECT r."productId", SUM(-r."quantity") AS qty
  FROM "StockMovement" r
  JOIN "Order" o ON o."id" = r."orderId"
  WHERE r."type" = 'RESERVATION'
    AND o."status" = 'CANCELLED'
    AND NOT EXISTS (SELECT 1 FROM "StockMovement" x WHERE x."orderId" = r."orderId" AND x."type" = 'RESERVATION_RELEASE')
    AND NOT EXISTS (SELECT 1 FROM "StockMovement" x WHERE x."orderId" = r."orderId" AND x."type" = 'SALE')
  GROUP BY r."productId"
)
UPDATE "Stock" s
SET "quantityReserved" = GREATEST(0, s."quantityReserved" - leaked.qty), "updatedAt" = NOW()
FROM leaked
WHERE s."productId" = leaked."productId";

INSERT INTO "StockMovement" ("id", "createdAt", "productId", "productTitle", "quantity", "type", "orderId", "notes", "isReservation")
SELECT gen_random_uuid()::text, NOW(), r."productId", r."productTitle", -r."quantity", 'RESERVATION_RELEASE', r."orderId",
       'Backfill: reservation released for cancelled order', true
FROM "StockMovement" r
JOIN "Order" o ON o."id" = r."orderId"
WHERE r."type" = 'RESERVATION'
  AND o."status" = 'CANCELLED'
  AND NOT EXISTS (SELECT 1 FROM "StockMovement" x WHERE x."orderId" = r."orderId" AND x."type" = 'RESERVATION_RELEASE')
  AND NOT EXISTS (SELECT 1 FROM "StockMovement" x WHERE x."orderId" = r."orderId" AND x."type" = 'SALE');

-- 3) Orders shipped by the oldest code consumed their reservation without a
--    release movement (Stock was already adjusted). Record the release only, so
--    the engine's per-order stock calculation sees nothing still reserved.
INSERT INTO "StockMovement" ("id", "createdAt", "productId", "productTitle", "quantity", "type", "orderId", "notes", "isReservation")
SELECT gen_random_uuid()::text, r."createdAt", r."productId", r."productTitle", -r."quantity", 'RESERVATION_RELEASE', r."orderId",
       'Backfill: reservation consumed by shipment (legacy)', true
FROM "StockMovement" r
WHERE r."type" = 'RESERVATION'
  AND EXISTS (SELECT 1 FROM "StockMovement" s WHERE s."orderId" = r."orderId" AND s."type" = 'SALE')
  AND NOT EXISTS (SELECT 1 FROM "StockMovement" x WHERE x."orderId" = r."orderId" AND x."type" = 'RESERVATION_RELEASE');