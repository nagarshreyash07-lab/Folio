CREATE TABLE "OfflineLicence" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "publicationId" UUID NOT NULL,
    "deviceId" UUID NOT NULL,
    "deviceName" VARCHAR(80) NOT NULL,
    "platform" VARCHAR(16) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "revokedBy" VARCHAR(16),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "renewedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "OfflineLicence_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "OfflineLicence_userId_publicationId_deviceId_key" ON "OfflineLicence"("userId", "publicationId", "deviceId");
CREATE INDEX "OfflineLicence_publicationId_idx" ON "OfflineLicence"("publicationId");
ALTER TABLE "OfflineLicence" ADD CONSTRAINT "OfflineLicence_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "OfflineLicence" ADD CONSTRAINT "OfflineLicence_publicationId_fkey" FOREIGN KEY ("publicationId") REFERENCES "Publication"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
