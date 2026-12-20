-- A log of SMS sent to customers. Adds one table and two enums; touches nothing existing.
CREATE TYPE "SmsKind" AS ENUM ('ORDER_RECEIVED', 'SHIPPED', 'DELAYED', 'CUSTOM');

CREATE TYPE "SmsStatus" AS ENUM ('SENT', 'FAILED', 'DELIVERED', 'UNDELIVERED');

CREATE TABLE "SmsMessage" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "orderId" TEXT,
    "phone" TEXT NOT NULL,
    "kind" "SmsKind" NOT NULL,
    "text" TEXT NOT NULL,
    "status" "SmsStatus" NOT NULL,
    "error" TEXT,
    "reference" TEXT,
    "actor" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SmsMessage_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "SmsMessage_reference_key" ON "SmsMessage"("reference");

CREATE INDEX "SmsMessage_createdAt_idx" ON "SmsMessage"("createdAt");

CREATE INDEX "SmsMessage_orderId_idx" ON "SmsMessage"("orderId");
