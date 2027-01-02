-- The buyer's resale reward is a fourth part of the price. The old checks left it out,
-- so every resale checkout with a buyer share above 0 was rejected by the database.
ALTER TABLE "CommerceOrder" ADD COLUMN "buyerRewardMinor" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "TransferSettlement" ADD COLUMN "buyerRewardMinor" BIGINT NOT NULL DEFAULT 0;

-- Databases first created with "db push" never had the checks and may already hold resale rows.
UPDATE "CommerceOrder" o SET "buyerRewardMinor" = i.total
FROM (SELECT "orderId", SUM("buyerRewardMinor") AS total FROM "OrderItem" GROUP BY "orderId") i
WHERE o."id" = i."orderId" AND i.total > 0
  AND o."platformCommissionMinor" + o."authorEarningsMinor" + o."sellerProceedsMinor" + i.total = o."subtotalMinor";
UPDATE "TransferSettlement" s SET "buyerRewardMinor" = o."buyerRewardMinor"
FROM "CommerceOrder" o WHERE o."id" = s."orderId" AND o."buyerRewardMinor" > 0
  AND s."authorRoyaltyMinor" + s."platformFeeMinor" + s."sellerProceedsMinor" + o."buyerRewardMinor" = s."grossMinor";

ALTER TABLE "CommerceOrder" DROP CONSTRAINT IF EXISTS "CommerceOrder_amounts_check";
ALTER TABLE "CommerceOrder" ADD CONSTRAINT "CommerceOrder_amounts_check" CHECK ("subtotalMinor">0 AND "platformCommissionMinor">=0 AND "authorEarningsMinor">=0 AND "sellerProceedsMinor">=0 AND "buyerRewardMinor">=0 AND "platformCommissionMinor"+"authorEarningsMinor"+"sellerProceedsMinor"+"buyerRewardMinor"="subtotalMinor");
ALTER TABLE "OrderItem" DROP CONSTRAINT IF EXISTS "OrderItem_amounts_check";
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_amounts_check" CHECK ("unitPriceMinor">0 AND "platformCommissionBps" BETWEEN 0 AND 10000 AND "commissionMinor">=0 AND "authorEarningsMinor">=0 AND "sellerProceedsMinor">=0 AND "buyerRewardMinor">=0 AND "commissionMinor"+"authorEarningsMinor"+"sellerProceedsMinor"+"buyerRewardMinor"="unitPriceMinor");
ALTER TABLE "TransferSettlement" DROP CONSTRAINT IF EXISTS "TransferSettlement_amounts_check";
ALTER TABLE "TransferSettlement" ADD CONSTRAINT "TransferSettlement_amounts_check" CHECK ("authorRoyaltyMinor">=0 AND "platformFeeMinor">=0 AND "sellerProceedsMinor">=0 AND "buyerRewardMinor">=0 AND "authorRoyaltyMinor"+"platformFeeMinor"+"sellerProceedsMinor"+"buyerRewardMinor"="grossMinor");
