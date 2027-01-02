ALTER TABLE "CommerceOrder"
ADD COLUMN "giftRecipientId" UUID;

ALTER TABLE "CommerceOrder"
ADD CONSTRAINT "CommerceOrder_giftRecipientId_fkey"
FOREIGN KEY ("giftRecipientId") REFERENCES "User"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "CommerceOrder_giftRecipientId_idx"
ON "CommerceOrder"("giftRecipientId");
