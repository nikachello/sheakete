-- Meta ad spend sync.
CREATE TABLE "AdSpendDay" (
    "id" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "campaignName" TEXT NOT NULL,
    "spend" DOUBLE PRECISION NOT NULL,
    "currency" TEXT NOT NULL,
    "rate" DOUBLE PRECISION NOT NULL,
    "spendGel" DOUBLE PRECISION NOT NULL,
    "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdSpendDay_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AdSpendDay_campaignId_day_key" ON "AdSpendDay"("campaignId", "day");
CREATE INDEX "AdSpendDay_day_idx" ON "AdSpendDay"("day");

CREATE TABLE "AdCampaign" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "productId" TEXT,
    "productTitle" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AdCampaign_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AdSync" (
    "id" TEXT NOT NULL,
    "lastRunAt" TIMESTAMP(3),
    "lastOkAt" TIMESTAMP(3),
    "lastError" TEXT,

    CONSTRAINT "AdSync_pkey" PRIMARY KEY ("id")
);
