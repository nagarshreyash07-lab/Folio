CREATE TYPE "WithdrawalStatus" AS ENUM ('REQUESTED', 'APPROVED', 'PAID', 'FAILED', 'REJECTED', 'CANCELLED');

CREATE TABLE "CoinSettings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "withdrawSellerCoins" BOOLEAN NOT NULL DEFAULT false,
    "withdrawBuyerRewardCoins" BOOLEAN NOT NULL DEFAULT false,
    "updatedById" UUID,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CoinSettings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "CoinSettings_single_row" CHECK ("id" = 1)
);

CREATE TABLE "CoinWithdrawal" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "amountMinor" BIGINT NOT NULL,
    "upiId" VARCHAR(120) NOT NULL,
    "status" "WithdrawalStatus" NOT NULL DEFAULT 'REQUESTED',
    "idempotencyKey" VARCHAR(100) NOT NULL,
    "externalReference" VARCHAR(120),
    "reason" VARCHAR(500),
    "decidedById" UUID,
    "paidById" UUID,
    "paidAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CoinWithdrawal_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "CoinWithdrawal_minimum_check" CHECK ("amountMinor" >= 100000),
    CONSTRAINT "CoinWithdrawal_paid_check" CHECK ("status" <> 'PAID' OR ("externalReference" IS NOT NULL AND "paidAt" IS NOT NULL))
);

CREATE UNIQUE INDEX "CoinWithdrawal_externalReference_key" ON "CoinWithdrawal"("externalReference");
CREATE UNIQUE INDEX "CoinWithdrawal_userId_idempotencyKey_key" ON "CoinWithdrawal"("userId", "idempotencyKey");
CREATE INDEX "CoinWithdrawal_status_createdAt_idx" ON "CoinWithdrawal"("status", "createdAt");
CREATE UNIQUE INDEX "CoinWithdrawal_one_open_per_user" ON "CoinWithdrawal"("userId") WHERE "status" IN ('REQUESTED', 'APPROVED');
ALTER TABLE "CoinWithdrawal" ADD CONSTRAINT "CoinWithdrawal_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
