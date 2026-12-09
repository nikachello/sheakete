-- Cleanup: tables and enums no code has ever written to (old drafts of
-- purchase orders, campaigns, snapshots, alerts, order items).
-- Safety: refuse to run if any of them holds data, so nothing is lost
-- silently. If this fails, look at the named table before going further.
DO $$
DECLARE t text; n bigint;
BEGIN
  FOREACH t IN ARRAY ARRAY['OrderItem','InventoryOrder','MarketingCampaign','CampaignSpendLog',
                           'ProductProfitSnapshot','CashFlowProjection','Alert','WeeklyMetricSnapshot']
  LOOP
    IF to_regclass(format('%I', t)) IS NOT NULL THEN
      EXECUTE format('SELECT count(*) FROM %I', t) INTO n;
      IF n > 0 THEN
        RAISE EXCEPTION 'Table "%" has % rows; not dropping it. Check it first.', t, n;
      END IF;
    END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM "Order" WHERE "marketingCampaignId" IS NOT NULL) THEN
    RAISE EXCEPTION 'Some orders are linked to a marketing campaign; not dropping it.';
  END IF;
END $$;

-- DropForeignKey
ALTER TABLE "Order" DROP CONSTRAINT "Order_marketingCampaignId_fkey";

-- DropForeignKey
ALTER TABLE "OrderItem" DROP CONSTRAINT "OrderItem_orderId_fkey";

-- DropForeignKey
ALTER TABLE "InventoryOrder" DROP CONSTRAINT "InventoryOrder_productId_fkey";

-- DropForeignKey
ALTER TABLE "CampaignSpendLog" DROP CONSTRAINT "CampaignSpendLog_campaignId_fkey";

-- AlterTable
ALTER TABLE "Order" DROP COLUMN "marketingCampaignId";

-- DropTable
DROP TABLE "OrderItem";

-- DropTable
DROP TABLE "InventoryOrder";

-- DropTable
DROP TABLE "MarketingCampaign";

-- DropTable
DROP TABLE "CampaignSpendLog";

-- DropTable
DROP TABLE "ProductProfitSnapshot";

-- DropTable
DROP TABLE "CashFlowProjection";

-- DropTable
DROP TABLE "Alert";

-- DropTable
DROP TABLE "WeeklyMetricSnapshot";

-- DropEnum
DROP TYPE "InventoryOrderStatus";

-- DropEnum
DROP TYPE "MarketingPlatform";

-- DropEnum
DROP TYPE "AlertSeverity";

-- DropEnum
DROP TYPE "AlertType";

