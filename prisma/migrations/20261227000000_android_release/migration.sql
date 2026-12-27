-- AlterTable
ALTER TABLE "OrderItem" ADD COLUMN "buyerRewardMinor" BIGINT NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "TransferListing" ADD COLUMN "couponCode" VARCHAR(16);

-- CreateTable
CREATE TABLE "Connection" (
    "id" UUID NOT NULL,
    "requesterId" UUID NOT NULL,
    "addresseeId" UUID NOT NULL,
    "pairKey" TEXT NOT NULL,
    "accepted" BOOLEAN NOT NULL DEFAULT false,
    "requesterReadAt" TIMESTAMP(3),
    "addresseeReadAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Connection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DirectMessage" (
    "id" UUID NOT NULL,
    "connectionId" UUID NOT NULL,
    "senderId" UUID NOT NULL,
    "body" VARCHAR(2000) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DirectMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuthorPayout" (
    "id" UUID NOT NULL,
    "authorUserId" UUID NOT NULL,
    "paidById" UUID NOT NULL,
    "amountMinor" BIGINT NOT NULL,
    "reference" VARCHAR(100) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuthorPayout_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserBlock" (
    "blockerId" UUID NOT NULL,
    "blockedId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserBlock_pkey" PRIMARY KEY ("blockerId","blockedId")
);

-- CreateIndex
CREATE UNIQUE INDEX "Connection_pairKey_key" ON "Connection"("pairKey");

-- CreateIndex
CREATE INDEX "DirectMessage_connectionId_createdAt_idx" ON "DirectMessage"("connectionId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "AuthorPayout_reference_key" ON "AuthorPayout"("reference");

-- CreateIndex
CREATE INDEX "AuthorPayout_authorUserId_idx" ON "AuthorPayout"("authorUserId");

-- CreateIndex
CREATE INDEX "UserBlock_blockedId_idx" ON "UserBlock"("blockedId");

-- CreateIndex
CREATE UNIQUE INDEX "TransferListing_couponCode_key" ON "TransferListing"("couponCode");

-- AddForeignKey
ALTER TABLE "DirectMessage" ADD CONSTRAINT "DirectMessage_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "Connection"("id") ON DELETE CASCADE ON UPDATE CASCADE;
