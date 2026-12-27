-- CreateEnum
CREATE TYPE "AccountStatus" AS ENUM ('PENDING_VERIFICATION', 'ACTIVE', 'SUSPENDED', 'DELETION_REQUESTED', 'DELETED');

-- CreateEnum
CREATE TYPE "PublicationStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'PUBLISHED', 'REJECTED', 'SUSPENDED', 'ARCHIVED', 'REMOVED');

-- CreateEnum
CREATE TYPE "LicenceStatus" AS ENUM ('DRAFT', 'PENDING', 'UNDER_REVIEW', 'APPROVED', 'NEEDS_CHANGES', 'REJECTED', 'EXPIRED', 'SUSPENDED', 'REVOKED');

-- CreateEnum
CREATE TYPE "LicenceReviewDecision" AS ENUM ('APPROVE', 'REQUEST_CHANGES', 'REJECT', 'REVOKE', 'EXPIRE');

-- CreateEnum
CREATE TYPE "LicenceEvidenceType" AS ENUM ('RIGHTS_DECLARATION', 'COPYRIGHT_CERTIFICATE', 'PERMISSION_LETTER', 'PUBLISHING_AGREEMENT', 'PUBLIC_DOMAIN_PROOF', 'CREATIVE_COMMONS_REFERENCE', 'OTHER');

-- CreateEnum
CREATE TYPE "TerritoryMode" AS ENUM ('WORLDWIDE', 'SPECIFIC_COUNTRIES');

-- CreateEnum
CREATE TYPE "LicenceRightType" AS ENUM ('ONLINE_READING', 'DOWNLOAD', 'PRINTING', 'OFFLINE_ACCESS', 'REDISTRIBUTION', 'COMMERCIAL_DISTRIBUTION', 'RESALE', 'OWNERSHIP_TRANSFER');

-- CreateEnum
CREATE TYPE "EntitlementStatus" AS ENUM ('ACTIVE', 'SUSPENDED', 'REVOKED', 'TRANSFERRED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "EntitlementSourceType" AS ENUM ('LEGACY', 'PURCHASE', 'FREE_CLAIM', 'ADMIN_GRANT', 'TRANSFER');

-- CreateEnum
CREATE TYPE "TransferStatus" AS ENUM ('LISTED', 'REQUESTED', 'AWAITING_PAYMENT', 'SETTLED', 'CANCELLED', 'EXPIRED', 'REJECTED');

-- CreateEnum
CREATE TYPE "PaymentProvider" AS ENUM ('RAZORPAY');

-- CreateEnum
CREATE TYPE "OrderStatus" AS ENUM ('PROVIDER_CREATING', 'PROVIDER_ERROR', 'AWAITING_PAYMENT', 'PAID', 'PAYMENT_FAILED', 'CANCELLED', 'PARTIALLY_REFUNDED', 'REFUND_PENDING', 'REFUNDED');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('CREATED', 'AUTHORIZED', 'CAPTURED', 'FAILED', 'PARTIALLY_REFUNDED', 'REFUNDED');

-- CreateEnum
CREATE TYPE "WebhookStatus" AS ENUM ('RECEIVED', 'PROCESSING', 'PROCESSED', 'IGNORED', 'FAILED');

-- CreateEnum
CREATE TYPE "RefundStatus" AS ENUM ('SUBMISSION_UNKNOWN', 'PENDING', 'PROCESSED', 'FAILED');

-- CreateEnum
CREATE TYPE "RoyaltyStatus" AS ENUM ('ACCRUED', 'PAYABLE', 'PAYOUT_PENDING', 'PAID', 'REVERSED');

-- CreateEnum
CREATE TYPE "PayoutStatus" AS ENUM ('PREPARED', 'PAID', 'CANCELLED');

-- CreateEnum
CREATE TYPE "DocumentStatus" AS ENUM ('UPLOADED', 'SCANNING', 'CLEAN', 'INFECTED', 'PROCESSING', 'PROCESSED', 'FAILED');

-- CreateEnum
CREATE TYPE "ReaderAssetKind" AS ENUM ('PDF_PAGE', 'EPUB_CHAPTER');

-- CreateEnum
CREATE TYPE "ReaderAssetJobStatus" AS ENUM ('QUEUED', 'PROCESSING', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "NotificationType" AS ENUM ('REVIEW_RECEIVED', 'AUTHOR_RESPONSE', 'REVIEW_MODERATED', 'REPORT_RESOLVED', 'PURCHASE_CONFIRMED', 'SYSTEM');

-- CreateEnum
CREATE TYPE "NotificationEmailStatus" AS ENUM ('NOT_REQUESTED', 'PENDING', 'PROCESSING', 'SENT', 'FAILED');

-- CreateEnum
CREATE TYPE "AuthTokenType" AS ENUM ('EMAIL_VERIFICATION', 'PASSWORD_RESET');

-- CreateEnum
CREATE TYPE "ReviewStatus" AS ENUM ('PUBLISHED', 'HIDDEN', 'REMOVED');

-- CreateEnum
CREATE TYPE "ReviewReportStatus" AS ENUM ('OPEN', 'UNDER_REVIEW', 'DISMISSED', 'ACTIONED');

-- CreateEnum
CREATE TYPE "UserReportStatus" AS ENUM ('OPEN', 'UNDER_REVIEW', 'DISMISSED', 'ACTIONED');

-- CreateTable
CREATE TABLE "User" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "status" "AccountStatus" NOT NULL DEFAULT 'PENDING_VERIFICATION',
    "emailVerifiedAt" TIMESTAMP(3),
    "termsAcceptedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserProfile" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "displayName" TEXT NOT NULL,
    "biography" TEXT,
    "avatarKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Role" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,

    CONSTRAINT "Role_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserRole" (
    "userId" UUID NOT NULL,
    "roleId" UUID NOT NULL,
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserRole_pkey" PRIMARY KEY ("userId","roleId")
);

-- CreateTable
CREATE TABLE "Publication" (
    "id" UUID NOT NULL,
    "creatorId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "subtitle" TEXT,
    "description" TEXT,
    "language" TEXT NOT NULL DEFAULT 'en',
    "status" "PublicationStatus" NOT NULL DEFAULT 'DRAFT',
    "slug" TEXT,
    "isbn" VARCHAR(20),
    "edition" VARCHAR(80),
    "publicationDate" TIMESTAMP(3),
    "priceMinor" BIGINT,
    "currency" VARCHAR(3),
    "coverStorageKey" TEXT,
    "coverMimeType" VARCHAR(50),
    "coverChecksumSha256" VARCHAR(64),
    "isFeatured" BOOLEAN NOT NULL DEFAULT false,
    "featuredAt" TIMESTAMP(3),
    "publishedAt" TIMESTAMP(3),
    "publishedVersionId" UUID,
    "publishedLicenceId" UUID,
    "publisherProfileId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Publication_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PublisherProfile" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" VARCHAR(3000),
    "website" VARCHAR(500),
    "verifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PublisherProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Category" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Category_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Tag" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Tag_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PublicationCategory" (
    "publicationId" UUID NOT NULL,
    "categoryId" UUID NOT NULL,

    CONSTRAINT "PublicationCategory_pkey" PRIMARY KEY ("publicationId","categoryId")
);

-- CreateTable
CREATE TABLE "PublicationTag" (
    "publicationId" UUID NOT NULL,
    "tagId" UUID NOT NULL,

    CONSTRAINT "PublicationTag_pkey" PRIMARY KEY ("publicationId","tagId")
);

-- CreateTable
CREATE TABLE "PublicationVersion" (
    "id" UUID NOT NULL,
    "publicationId" UUID NOT NULL,
    "versionNumber" INTEGER NOT NULL,
    "originalFileId" UUID NOT NULL,
    "checksumSha256" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PublicationVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PublicationFile" (
    "id" UUID NOT NULL,
    "storageKey" TEXT NOT NULL,
    "bucketName" TEXT NOT NULL,
    "originalName" TEXT NOT NULL,
    "detectedMime" TEXT NOT NULL,
    "uploadedById" UUID,
    "sizeBytes" BIGINT NOT NULL,
    "checksumSha256" TEXT NOT NULL,
    "status" "DocumentStatus" NOT NULL DEFAULT 'UPLOADED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PublicationFile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LicenceRecord" (
    "id" UUID NOT NULL,
    "publicationId" UUID NOT NULL,
    "publicationVersionId" UUID,
    "rightsHolderId" UUID NOT NULL,
    "status" "LicenceStatus" NOT NULL DEFAULT 'DRAFT',
    "versionNumber" INTEGER NOT NULL DEFAULT 1,
    "licenceType" TEXT NOT NULL,
    "rightsHolderName" TEXT NOT NULL,
    "ownershipBasis" TEXT NOT NULL,
    "sourceReference" TEXT,
    "territoryMode" "TerritoryMode" NOT NULL DEFAULT 'WORLDWIDE',
    "territories" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "validFrom" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "submittedAt" TIMESTAMP(3),
    "approvedAt" TIMESTAMP(3),
    "reviewerId" UUID,
    "decisionReason" TEXT,
    "reviewNotes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LicenceRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LicenceRight" (
    "id" UUID NOT NULL,
    "licenceId" UUID NOT NULL,
    "rightType" "LicenceRightType" NOT NULL,
    "allowed" BOOLEAN NOT NULL,
    "conditions" JSONB,

    CONSTRAINT "LicenceRight_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LicenceDocument" (
    "id" UUID NOT NULL,
    "licenceId" UUID NOT NULL,
    "uploadedById" UUID,
    "storageKey" TEXT NOT NULL,
    "originalName" TEXT NOT NULL,
    "detectedMime" TEXT NOT NULL,
    "documentType" "LicenceEvidenceType" NOT NULL,
    "sizeBytes" BIGINT NOT NULL,
    "checksumSha256" TEXT NOT NULL,
    "status" "DocumentStatus" NOT NULL DEFAULT 'UPLOADED',
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LicenceDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LicenceReview" (
    "id" UUID NOT NULL,
    "licenceId" UUID NOT NULL,
    "reviewerId" UUID NOT NULL,
    "decision" "LicenceReviewDecision" NOT NULL,
    "publicReason" TEXT NOT NULL,
    "internalNotes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LicenceReview_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Entitlement" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "publicationId" UUID NOT NULL,
    "status" "EntitlementStatus" NOT NULL DEFAULT 'ACTIVE',
    "sourceType" "EntitlementSourceType" NOT NULL DEFAULT 'LEGACY',
    "grantedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "grantedById" UUID,
    "expiresAt" TIMESTAMP(3),
    "suspendedAt" TIMESTAMP(3),
    "suspensionReason" VARCHAR(500),
    "revokedAt" TIMESTAMP(3),
    "revocationReason" VARCHAR(500),
    "sourceOrderId" UUID,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Entitlement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EntitlementHistory" (
    "id" UUID NOT NULL,
    "entitlementId" UUID NOT NULL,
    "action" TEXT NOT NULL,
    "actorUserId" UUID,
    "reason" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EntitlementHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReaderAssetJob" (
    "id" UUID NOT NULL,
    "publicationId" UUID NOT NULL,
    "publicationVersionId" UUID NOT NULL,
    "status" "ReaderAssetJobStatus" NOT NULL DEFAULT 'QUEUED',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lockedAt" TIMESTAMP(3),
    "lastError" VARCHAR(1000),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReaderAssetJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PublicationAsset" (
    "id" UUID NOT NULL,
    "publicationVersionId" UUID NOT NULL,
    "kind" "ReaderAssetKind" NOT NULL,
    "sequence" INTEGER NOT NULL,
    "title" VARCHAR(500),
    "storageKey" TEXT NOT NULL,
    "mimeType" VARCHAR(100) NOT NULL,
    "checksumSha256" VARCHAR(64) NOT NULL,
    "sizeBytes" BIGINT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PublicationAsset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReadingSession" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "publicationId" UUID NOT NULL,
    "publicationVersionId" UUID NOT NULL,
    "publicationLicenceId" UUID NOT NULL,
    "authSessionId" UUID NOT NULL,
    "tokenHash" VARCHAR(64) NOT NULL,
    "watermarkCode" VARCHAR(16) NOT NULL,
    "userAgent" VARCHAR(512),
    "ipHash" VARCHAR(64),
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "lastActivityAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReadingSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReadingProgress" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "publicationId" UUID NOT NULL,
    "publicationVersionId" UUID NOT NULL,
    "currentAssetSequence" INTEGER NOT NULL DEFAULT 1,
    "progressBasisPoints" INTEGER NOT NULL DEFAULT 0,
    "lastReadAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReadingProgress_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Bookmark" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "publicationId" UUID NOT NULL,
    "publicationVersionId" UUID NOT NULL,
    "assetSequence" INTEGER NOT NULL,
    "label" VARCHAR(160),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Bookmark_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Highlight" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "publicationId" UUID NOT NULL,
    "publicationVersionId" UUID NOT NULL,
    "assetSequence" INTEGER NOT NULL,
    "startOffset" INTEGER NOT NULL,
    "endOffset" INTEGER NOT NULL,
    "selectedText" VARCHAR(2000) NOT NULL,
    "color" VARCHAR(7) NOT NULL DEFAULT '#f3d6a5',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Highlight_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReadingNote" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "publicationId" UUID NOT NULL,
    "publicationVersionId" UUID NOT NULL,
    "assetSequence" INTEGER NOT NULL,
    "content" VARCHAR(5000) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReadingNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserSession" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userAgent" VARCHAR(512),
    "ipHash" VARCHAR(64),

    CONSTRAINT "UserSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" UUID NOT NULL,
    "actorUserId" UUID,
    "action" TEXT NOT NULL,
    "resourceType" TEXT NOT NULL,
    "resourceId" TEXT,
    "reason" TEXT,
    "metadata" JSONB,
    "previousHash" TEXT,
    "entryHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuthToken" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "type" "AuthTokenType" NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuthToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommerceOrder" (
    "id" UUID NOT NULL,
    "orderNumber" VARCHAR(40) NOT NULL,
    "userId" UUID NOT NULL,
    "status" "OrderStatus" NOT NULL DEFAULT 'PROVIDER_ERROR',
    "provider" "PaymentProvider" NOT NULL DEFAULT 'RAZORPAY',
    "providerOrderId" VARCHAR(100),
    "idempotencyKey" VARCHAR(100) NOT NULL,
    "currency" VARCHAR(3) NOT NULL,
    "subtotalMinor" BIGINT NOT NULL,
    "coinUsedMinor" BIGINT NOT NULL DEFAULT 0,
    "platformCommissionMinor" BIGINT NOT NULL,
    "authorEarningsMinor" BIGINT NOT NULL,
    "failureReason" VARCHAR(500),
    "paidAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "isResale" BOOLEAN NOT NULL DEFAULT false,
    "sellerProceedsMinor" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "CommerceOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderItem" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "publicationId" UUID NOT NULL,
    "publicationVersionId" UUID NOT NULL,
    "licenceId" UUID NOT NULL,
    "authorUserId" UUID NOT NULL,
    "titleSnapshot" VARCHAR(500) NOT NULL,
    "unitPriceMinor" BIGINT NOT NULL,
    "platformCommissionBps" INTEGER NOT NULL,
    "commissionMinor" BIGINT NOT NULL,
    "authorEarningsMinor" BIGINT NOT NULL,
    "currency" VARCHAR(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sellerProceedsMinor" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "OrderItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentAttempt" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "provider" "PaymentProvider" NOT NULL,
    "providerOrderId" VARCHAR(100) NOT NULL,
    "providerPaymentId" VARCHAR(100),
    "amountMinor" BIGINT NOT NULL,
    "currency" VARCHAR(3) NOT NULL,
    "status" "PaymentStatus" NOT NULL DEFAULT 'CREATED',
    "checkoutSignatureVerified" BOOLEAN NOT NULL DEFAULT false,
    "webhookSignatureVerified" BOOLEAN NOT NULL DEFAULT false,
    "capturedAt" TIMESTAMP(3),
    "failureCode" VARCHAR(120),
    "failureDescription" VARCHAR(500),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaymentAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentWebhookEvent" (
    "id" UUID NOT NULL,
    "provider" "PaymentProvider" NOT NULL,
    "providerEventId" VARCHAR(150) NOT NULL,
    "eventType" VARCHAR(100) NOT NULL,
    "payloadSha256" VARCHAR(64) NOT NULL,
    "payload" JSONB,
    "status" "WebhookStatus" NOT NULL DEFAULT 'RECEIVED',
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lockedAt" TIMESTAMP(3),
    "failureReason" VARCHAR(500),
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),

    CONSTRAINT "PaymentWebhookEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Refund" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "paymentAttemptId" UUID NOT NULL,
    "providerRefundId" VARCHAR(100),
    "amountMinor" BIGINT NOT NULL,
    "currency" VARCHAR(3) NOT NULL,
    "status" "RefundStatus" NOT NULL DEFAULT 'SUBMISSION_UNKNOWN',
    "reason" VARCHAR(500) NOT NULL,
    "idempotencyKey" VARCHAR(100) NOT NULL,
    "providerReceipt" VARCHAR(40) NOT NULL,
    "requestedById" UUID NOT NULL,
    "settledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Refund_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Royalty" (
    "id" UUID NOT NULL,
    "orderItemId" UUID NOT NULL,
    "authorUserId" UUID NOT NULL,
    "reviewedById" UUID,
    "grossMinor" BIGINT NOT NULL,
    "platformCommissionMinor" BIGINT NOT NULL,
    "refundedMinor" BIGINT NOT NULL DEFAULT 0,
    "netMinor" BIGINT NOT NULL,
    "currency" VARCHAR(3) NOT NULL,
    "status" "RoyaltyStatus" NOT NULL DEFAULT 'ACCRUED',
    "reviewReason" VARCHAR(500),
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Royalty_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Payout" (
    "id" UUID NOT NULL,
    "payoutNumber" VARCHAR(40) NOT NULL,
    "authorUserId" UUID NOT NULL,
    "createdById" UUID NOT NULL,
    "amountMinor" BIGINT NOT NULL,
    "currency" VARCHAR(3) NOT NULL,
    "status" "PayoutStatus" NOT NULL DEFAULT 'PREPARED',
    "externalReference" VARCHAR(150),
    "notes" VARCHAR(1000),
    "paidAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Payout_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayoutLine" (
    "id" UUID NOT NULL,
    "payoutId" UUID NOT NULL,
    "royaltyId" UUID NOT NULL,
    "amountMinor" BIGINT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PayoutLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TransferListing" (
    "id" UUID NOT NULL,
    "entitlementId" UUID NOT NULL,
    "sellerUserId" UUID NOT NULL,
    "publicationId" UUID NOT NULL,
    "askingPriceMinor" BIGINT NOT NULL,
    "currency" VARCHAR(3) NOT NULL,
    "status" "TransferStatus" NOT NULL DEFAULT 'LISTED',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "reservedUntil" TIMESTAMP(3),

    CONSTRAINT "TransferListing_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TransferRequest" (
    "id" UUID NOT NULL,
    "listingId" UUID NOT NULL,
    "buyerUserId" UUID NOT NULL,
    "sellerUserId" UUID NOT NULL,
    "entitlementId" UUID NOT NULL,
    "publicationId" UUID NOT NULL,
    "amountMinor" BIGINT NOT NULL,
    "currency" VARCHAR(3) NOT NULL,
    "status" "TransferStatus" NOT NULL DEFAULT 'REQUESTED',
    "orderId" UUID,
    "settledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TransferRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TransferAudit" (
    "id" UUID NOT NULL,
    "transferId" UUID NOT NULL,
    "actorUserId" UUID,
    "action" VARCHAR(80) NOT NULL,
    "reason" VARCHAR(500),
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TransferAudit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PublicationReview" (
    "id" UUID NOT NULL,
    "publicationId" UUID NOT NULL,
    "reviewerUserId" UUID NOT NULL,
    "entitlementId" UUID NOT NULL,
    "rating" INTEGER NOT NULL,
    "title" VARCHAR(120),
    "body" VARCHAR(4000) NOT NULL,
    "status" "ReviewStatus" NOT NULL DEFAULT 'PUBLISHED',
    "authorResponse" VARCHAR(2000),
    "authorRespondedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PublicationReview_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReviewReport" (
    "id" UUID NOT NULL,
    "reviewId" UUID NOT NULL,
    "reporterUserId" UUID NOT NULL,
    "reason" VARCHAR(60) NOT NULL,
    "details" VARCHAR(1000),
    "status" "ReviewReportStatus" NOT NULL DEFAULT 'OPEN',
    "moderatorUserId" UUID,
    "resolutionNote" VARCHAR(1000),
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReviewReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserReport" (
    "id" UUID NOT NULL,
    "targetUserId" UUID NOT NULL,
    "reporterUserId" UUID NOT NULL,
    "reason" VARCHAR(60) NOT NULL,
    "details" VARCHAR(1000),
    "status" "UserReportStatus" NOT NULL DEFAULT 'OPEN',
    "moderatorUserId" UUID,
    "resolutionNote" VARCHAR(1000),
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ModerationAction" (
    "id" UUID NOT NULL,
    "moderatorUserId" UUID NOT NULL,
    "targetType" VARCHAR(30) NOT NULL,
    "targetId" UUID NOT NULL,
    "action" VARCHAR(60) NOT NULL,
    "reason" VARCHAR(1000) NOT NULL,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ModerationAction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "type" "NotificationType" NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "message" VARCHAR(1000) NOT NULL,
    "href" VARCHAR(500),
    "metadata" JSONB,
    "readAt" TIMESTAMP(3),
    "emailStatus" "NotificationEmailStatus" NOT NULL DEFAULT 'NOT_REQUESTED',
    "emailAttempts" INTEGER NOT NULL DEFAULT 0,
    "emailLockedAt" TIMESTAMP(3),
    "emailSentAt" TIMESTAMP(3),
    "emailNextAttemptAt" TIMESTAMP(3),
    "emailLastError" VARCHAR(1000),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotificationPreference" (
    "userId" UUID NOT NULL,
    "emailEnabled" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NotificationPreference_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "TransferSettlement" (
    "id" UUID NOT NULL,
    "transferId" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "sellerUserId" UUID NOT NULL,
    "sellerSourceOrderId" UUID,
    "grossMinor" BIGINT NOT NULL,
    "authorRoyaltyMinor" BIGINT NOT NULL,
    "platformFeeMinor" BIGINT NOT NULL,
    "sellerProceedsMinor" BIGINT NOT NULL,
    "currency" VARCHAR(3) NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'HELD',
    "externalReference" VARCHAR(120),
    "paidAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TransferSettlement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResalePolicyVersion" (
    "id" UUID NOT NULL,
    "publicationId" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "enabled" BOOLEAN NOT NULL,
    "fixedPriceMinor" BIGINT,
    "minPriceMinor" BIGINT NOT NULL,
    "maxPriceMinor" BIGINT NOT NULL,
    "authorRoyaltyBps" INTEGER NOT NULL,
    "maxResales" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ResalePolicyVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WalletEntry" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "category" VARCHAR(10) NOT NULL,
    "amountMinor" BIGINT NOT NULL,
    "reason" VARCHAR(200) NOT NULL,
    "idempotencyKey" VARCHAR(120) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WalletEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "User_status_createdAt_idx" ON "User"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "UserProfile_userId_key" ON "UserProfile"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Role_name_key" ON "Role"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Publication_slug_key" ON "Publication"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "Publication_coverStorageKey_key" ON "Publication"("coverStorageKey");

-- CreateIndex
CREATE UNIQUE INDEX "Publication_publishedVersionId_key" ON "Publication"("publishedVersionId");

-- CreateIndex
CREATE UNIQUE INDEX "Publication_publishedLicenceId_key" ON "Publication"("publishedLicenceId");

-- CreateIndex
CREATE INDEX "Publication_status_createdAt_idx" ON "Publication"("status", "createdAt");

-- CreateIndex
CREATE INDEX "Publication_creatorId_status_idx" ON "Publication"("creatorId", "status");

-- CreateIndex
CREATE INDEX "Publication_status_publishedAt_idx" ON "Publication"("status", "publishedAt");

-- CreateIndex
CREATE INDEX "Publication_isFeatured_publishedAt_idx" ON "Publication"("isFeatured", "publishedAt");

-- CreateIndex
CREATE INDEX "Publication_publisherProfileId_status_idx" ON "Publication"("publisherProfileId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "PublisherProfile_userId_key" ON "PublisherProfile"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "PublisherProfile_slug_key" ON "PublisherProfile"("slug");

-- CreateIndex
CREATE INDEX "PublisherProfile_verifiedAt_name_idx" ON "PublisherProfile"("verifiedAt", "name");

-- CreateIndex
CREATE UNIQUE INDEX "Category_name_key" ON "Category"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Category_slug_key" ON "Category"("slug");

-- CreateIndex
CREATE INDEX "Category_isActive_name_idx" ON "Category"("isActive", "name");

-- CreateIndex
CREATE UNIQUE INDEX "Tag_name_key" ON "Tag"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Tag_slug_key" ON "Tag"("slug");

-- CreateIndex
CREATE INDEX "Tag_name_idx" ON "Tag"("name");

-- CreateIndex
CREATE INDEX "PublicationCategory_categoryId_publicationId_idx" ON "PublicationCategory"("categoryId", "publicationId");

-- CreateIndex
CREATE INDEX "PublicationTag_tagId_publicationId_idx" ON "PublicationTag"("tagId", "publicationId");

-- CreateIndex
CREATE UNIQUE INDEX "PublicationVersion_originalFileId_key" ON "PublicationVersion"("originalFileId");

-- CreateIndex
CREATE UNIQUE INDEX "PublicationVersion_publicationId_versionNumber_key" ON "PublicationVersion"("publicationId", "versionNumber");

-- CreateIndex
CREATE UNIQUE INDEX "PublicationFile_storageKey_key" ON "PublicationFile"("storageKey");

-- CreateIndex
CREATE INDEX "PublicationFile_status_createdAt_idx" ON "PublicationFile"("status", "createdAt");

-- CreateIndex
CREATE INDEX "PublicationFile_uploadedById_createdAt_idx" ON "PublicationFile"("uploadedById", "createdAt");

-- CreateIndex
CREATE INDEX "LicenceRecord_publicationId_status_idx" ON "LicenceRecord"("publicationId", "status");

-- CreateIndex
CREATE INDEX "LicenceRecord_status_expiresAt_idx" ON "LicenceRecord"("status", "expiresAt");

-- CreateIndex
CREATE INDEX "LicenceRecord_status_submittedAt_idx" ON "LicenceRecord"("status", "submittedAt");

-- CreateIndex
CREATE INDEX "LicenceRecord_rightsHolderId_status_idx" ON "LicenceRecord"("rightsHolderId", "status");

-- CreateIndex
CREATE INDEX "LicenceRecord_reviewerId_status_idx" ON "LicenceRecord"("reviewerId", "status");

-- CreateIndex
CREATE INDEX "LicenceRecord_publicationVersionId_status_idx" ON "LicenceRecord"("publicationVersionId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "LicenceRecord_publicationId_versionNumber_key" ON "LicenceRecord"("publicationId", "versionNumber");

-- CreateIndex
CREATE UNIQUE INDEX "LicenceRight_licenceId_rightType_key" ON "LicenceRight"("licenceId", "rightType");

-- CreateIndex
CREATE UNIQUE INDEX "LicenceDocument_storageKey_key" ON "LicenceDocument"("storageKey");

-- CreateIndex
CREATE INDEX "LicenceDocument_licenceId_status_uploadedAt_idx" ON "LicenceDocument"("licenceId", "status", "uploadedAt");

-- CreateIndex
CREATE INDEX "LicenceDocument_uploadedById_uploadedAt_idx" ON "LicenceDocument"("uploadedById", "uploadedAt");

-- CreateIndex
CREATE INDEX "LicenceReview_licenceId_createdAt_idx" ON "LicenceReview"("licenceId", "createdAt");

-- CreateIndex
CREATE INDEX "LicenceReview_reviewerId_createdAt_idx" ON "LicenceReview"("reviewerId", "createdAt");

-- CreateIndex
CREATE INDEX "Entitlement_userId_status_updatedAt_idx" ON "Entitlement"("userId", "status", "updatedAt");

-- CreateIndex
CREATE INDEX "Entitlement_publicationId_status_idx" ON "Entitlement"("publicationId", "status");

-- CreateIndex
CREATE INDEX "Entitlement_status_expiresAt_idx" ON "Entitlement"("status", "expiresAt");

-- CreateIndex
CREATE INDEX "Entitlement_grantedById_grantedAt_idx" ON "Entitlement"("grantedById", "grantedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Entitlement_userId_publicationId_key" ON "Entitlement"("userId", "publicationId");

-- CreateIndex
CREATE INDEX "EntitlementHistory_entitlementId_createdAt_idx" ON "EntitlementHistory"("entitlementId", "createdAt");

-- CreateIndex
CREATE INDEX "EntitlementHistory_actorUserId_createdAt_idx" ON "EntitlementHistory"("actorUserId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ReaderAssetJob_publicationVersionId_key" ON "ReaderAssetJob"("publicationVersionId");

-- CreateIndex
CREATE INDEX "ReaderAssetJob_status_createdAt_idx" ON "ReaderAssetJob"("status", "createdAt");

-- CreateIndex
CREATE INDEX "ReaderAssetJob_status_lockedAt_idx" ON "ReaderAssetJob"("status", "lockedAt");

-- CreateIndex
CREATE UNIQUE INDEX "PublicationAsset_storageKey_key" ON "PublicationAsset"("storageKey");

-- CreateIndex
CREATE INDEX "PublicationAsset_publicationVersionId_kind_sequence_idx" ON "PublicationAsset"("publicationVersionId", "kind", "sequence");

-- CreateIndex
CREATE UNIQUE INDEX "PublicationAsset_publicationVersionId_kind_sequence_key" ON "PublicationAsset"("publicationVersionId", "kind", "sequence");

-- CreateIndex
CREATE UNIQUE INDEX "ReadingSession_tokenHash_key" ON "ReadingSession"("tokenHash");

-- CreateIndex
CREATE INDEX "ReadingSession_userId_expiresAt_revokedAt_idx" ON "ReadingSession"("userId", "expiresAt", "revokedAt");

-- CreateIndex
CREATE INDEX "ReadingSession_publicationId_expiresAt_revokedAt_idx" ON "ReadingSession"("publicationId", "expiresAt", "revokedAt");

-- CreateIndex
CREATE INDEX "ReadingSession_publicationVersionId_expiresAt_revokedAt_idx" ON "ReadingSession"("publicationVersionId", "expiresAt", "revokedAt");

-- CreateIndex
CREATE INDEX "ReadingSession_publicationLicenceId_expiresAt_revokedAt_idx" ON "ReadingSession"("publicationLicenceId", "expiresAt", "revokedAt");

-- CreateIndex
CREATE INDEX "ReadingSession_authSessionId_expiresAt_revokedAt_idx" ON "ReadingSession"("authSessionId", "expiresAt", "revokedAt");

-- CreateIndex
CREATE INDEX "ReadingProgress_userId_lastReadAt_idx" ON "ReadingProgress"("userId", "lastReadAt");

-- CreateIndex
CREATE UNIQUE INDEX "ReadingProgress_userId_publicationId_key" ON "ReadingProgress"("userId", "publicationId");

-- CreateIndex
CREATE INDEX "Bookmark_userId_publicationId_assetSequence_idx" ON "Bookmark"("userId", "publicationId", "assetSequence");

-- CreateIndex
CREATE INDEX "Highlight_userId_publicationId_assetSequence_idx" ON "Highlight"("userId", "publicationId", "assetSequence");

-- CreateIndex
CREATE INDEX "ReadingNote_userId_publicationId_assetSequence_idx" ON "ReadingNote"("userId", "publicationId", "assetSequence");

-- CreateIndex
CREATE UNIQUE INDEX "UserSession_tokenHash_key" ON "UserSession"("tokenHash");

-- CreateIndex
CREATE INDEX "UserSession_userId_expiresAt_idx" ON "UserSession"("userId", "expiresAt");

-- CreateIndex
CREATE INDEX "UserSession_userId_revokedAt_expiresAt_idx" ON "UserSession"("userId", "revokedAt", "expiresAt");

-- CreateIndex
CREATE INDEX "AuditLog_resourceType_resourceId_createdAt_idx" ON "AuditLog"("resourceType", "resourceId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_actorUserId_createdAt_idx" ON "AuditLog"("actorUserId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "AuthToken_tokenHash_key" ON "AuthToken"("tokenHash");

-- CreateIndex
CREATE INDEX "AuthToken_userId_type_expiresAt_idx" ON "AuthToken"("userId", "type", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "CommerceOrder_orderNumber_key" ON "CommerceOrder"("orderNumber");

-- CreateIndex
CREATE UNIQUE INDEX "CommerceOrder_providerOrderId_key" ON "CommerceOrder"("providerOrderId");

-- CreateIndex
CREATE INDEX "CommerceOrder_userId_status_createdAt_idx" ON "CommerceOrder"("userId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "CommerceOrder_status_createdAt_idx" ON "CommerceOrder"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "CommerceOrder_userId_idempotencyKey_key" ON "CommerceOrder"("userId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "OrderItem_authorUserId_createdAt_idx" ON "OrderItem"("authorUserId", "createdAt");

-- CreateIndex
CREATE INDEX "OrderItem_publicationId_createdAt_idx" ON "OrderItem"("publicationId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "OrderItem_orderId_publicationId_key" ON "OrderItem"("orderId", "publicationId");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentAttempt_providerPaymentId_key" ON "PaymentAttempt"("providerPaymentId");

-- CreateIndex
CREATE INDEX "PaymentAttempt_orderId_status_createdAt_idx" ON "PaymentAttempt"("orderId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "PaymentAttempt_providerOrderId_idx" ON "PaymentAttempt"("providerOrderId");

-- CreateIndex
CREATE INDEX "PaymentWebhookEvent_status_receivedAt_idx" ON "PaymentWebhookEvent"("status", "receivedAt");

-- CreateIndex
CREATE INDEX "PaymentWebhookEvent_status_nextAttemptAt_receivedAt_idx" ON "PaymentWebhookEvent"("status", "nextAttemptAt", "receivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentWebhookEvent_provider_providerEventId_key" ON "PaymentWebhookEvent"("provider", "providerEventId");

-- CreateIndex
CREATE UNIQUE INDEX "Refund_providerRefundId_key" ON "Refund"("providerRefundId");

-- CreateIndex
CREATE UNIQUE INDEX "Refund_providerReceipt_key" ON "Refund"("providerReceipt");

-- CreateIndex
CREATE INDEX "Refund_orderId_status_createdAt_idx" ON "Refund"("orderId", "status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Refund_orderId_idempotencyKey_key" ON "Refund"("orderId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "Royalty_orderItemId_key" ON "Royalty"("orderItemId");

-- CreateIndex
CREATE INDEX "Royalty_authorUserId_status_createdAt_idx" ON "Royalty"("authorUserId", "status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Payout_payoutNumber_key" ON "Payout"("payoutNumber");

-- CreateIndex
CREATE INDEX "Payout_authorUserId_status_createdAt_idx" ON "Payout"("authorUserId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "Payout_status_createdAt_idx" ON "Payout"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "PayoutLine_royaltyId_key" ON "PayoutLine"("royaltyId");

-- CreateIndex
CREATE INDEX "PayoutLine_payoutId_idx" ON "PayoutLine"("payoutId");

-- CreateIndex
CREATE INDEX "TransferListing_status_expiresAt_createdAt_idx" ON "TransferListing"("status", "expiresAt", "createdAt");

-- CreateIndex
CREATE INDEX "TransferListing_sellerUserId_status_idx" ON "TransferListing"("sellerUserId", "status");

-- CreateIndex
CREATE INDEX "TransferListing_entitlementId_status_idx" ON "TransferListing"("entitlementId", "status");

-- CreateIndex
CREATE INDEX "TransferRequest_buyerUserId_status_createdAt_idx" ON "TransferRequest"("buyerUserId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "TransferRequest_sellerUserId_status_createdAt_idx" ON "TransferRequest"("sellerUserId", "status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "TransferRequest_orderId_key" ON "TransferRequest"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "TransferRequest_listingId_buyerUserId_key" ON "TransferRequest"("listingId", "buyerUserId");

-- CreateIndex
CREATE INDEX "TransferAudit_transferId_createdAt_idx" ON "TransferAudit"("transferId", "createdAt");

-- CreateIndex
CREATE INDEX "PublicationReview_publicationId_status_createdAt_idx" ON "PublicationReview"("publicationId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "PublicationReview_reviewerUserId_createdAt_idx" ON "PublicationReview"("reviewerUserId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "PublicationReview_publicationId_reviewerUserId_key" ON "PublicationReview"("publicationId", "reviewerUserId");

-- CreateIndex
CREATE UNIQUE INDEX "PublicationReview_entitlementId_key" ON "PublicationReview"("entitlementId");

-- CreateIndex
CREATE INDEX "ReviewReport_status_createdAt_idx" ON "ReviewReport"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ReviewReport_reviewId_reporterUserId_key" ON "ReviewReport"("reviewId", "reporterUserId");

-- CreateIndex
CREATE INDEX "UserReport_status_createdAt_idx" ON "UserReport"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "UserReport_targetUserId_reporterUserId_key" ON "UserReport"("targetUserId", "reporterUserId");

-- CreateIndex
CREATE INDEX "ModerationAction_targetType_targetId_createdAt_idx" ON "ModerationAction"("targetType", "targetId", "createdAt");

-- CreateIndex
CREATE INDEX "ModerationAction_moderatorUserId_createdAt_idx" ON "ModerationAction"("moderatorUserId", "createdAt");

-- CreateIndex
CREATE INDEX "Notification_userId_readAt_createdAt_idx" ON "Notification"("userId", "readAt", "createdAt");

-- CreateIndex
CREATE INDEX "Notification_emailStatus_emailNextAttemptAt_createdAt_idx" ON "Notification"("emailStatus", "emailNextAttemptAt", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "TransferSettlement_transferId_key" ON "TransferSettlement"("transferId");

-- CreateIndex
CREATE UNIQUE INDEX "TransferSettlement_orderId_key" ON "TransferSettlement"("orderId");

-- CreateIndex
CREATE INDEX "TransferSettlement_status_createdAt_idx" ON "TransferSettlement"("status", "createdAt");

-- CreateIndex
CREATE INDEX "TransferSettlement_sellerSourceOrderId_idx" ON "TransferSettlement"("sellerSourceOrderId");

-- CreateIndex
CREATE UNIQUE INDEX "ResalePolicyVersion_publicationId_version_key" ON "ResalePolicyVersion"("publicationId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "WalletEntry_idempotencyKey_key" ON "WalletEntry"("idempotencyKey");

-- CreateIndex
CREATE INDEX "WalletEntry_userId_category_idx" ON "WalletEntry"("userId", "category");

-- AddForeignKey
ALTER TABLE "UserProfile" ADD CONSTRAINT "UserProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserRole" ADD CONSTRAINT "UserRole_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserRole" ADD CONSTRAINT "UserRole_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "Role"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Publication" ADD CONSTRAINT "Publication_creatorId_fkey" FOREIGN KEY ("creatorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Publication" ADD CONSTRAINT "Publication_publishedVersionId_fkey" FOREIGN KEY ("publishedVersionId") REFERENCES "PublicationVersion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Publication" ADD CONSTRAINT "Publication_publishedLicenceId_fkey" FOREIGN KEY ("publishedLicenceId") REFERENCES "LicenceRecord"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Publication" ADD CONSTRAINT "Publication_publisherProfileId_fkey" FOREIGN KEY ("publisherProfileId") REFERENCES "PublisherProfile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PublisherProfile" ADD CONSTRAINT "PublisherProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PublicationCategory" ADD CONSTRAINT "PublicationCategory_publicationId_fkey" FOREIGN KEY ("publicationId") REFERENCES "Publication"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PublicationCategory" ADD CONSTRAINT "PublicationCategory_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PublicationTag" ADD CONSTRAINT "PublicationTag_publicationId_fkey" FOREIGN KEY ("publicationId") REFERENCES "Publication"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PublicationTag" ADD CONSTRAINT "PublicationTag_tagId_fkey" FOREIGN KEY ("tagId") REFERENCES "Tag"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PublicationVersion" ADD CONSTRAINT "PublicationVersion_publicationId_fkey" FOREIGN KEY ("publicationId") REFERENCES "Publication"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PublicationVersion" ADD CONSTRAINT "PublicationVersion_originalFileId_fkey" FOREIGN KEY ("originalFileId") REFERENCES "PublicationFile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PublicationFile" ADD CONSTRAINT "PublicationFile_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LicenceRecord" ADD CONSTRAINT "LicenceRecord_publicationId_fkey" FOREIGN KEY ("publicationId") REFERENCES "Publication"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LicenceRecord" ADD CONSTRAINT "LicenceRecord_publicationVersionId_fkey" FOREIGN KEY ("publicationVersionId") REFERENCES "PublicationVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LicenceRecord" ADD CONSTRAINT "LicenceRecord_rightsHolderId_fkey" FOREIGN KEY ("rightsHolderId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LicenceRecord" ADD CONSTRAINT "LicenceRecord_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LicenceRight" ADD CONSTRAINT "LicenceRight_licenceId_fkey" FOREIGN KEY ("licenceId") REFERENCES "LicenceRecord"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LicenceDocument" ADD CONSTRAINT "LicenceDocument_licenceId_fkey" FOREIGN KEY ("licenceId") REFERENCES "LicenceRecord"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LicenceDocument" ADD CONSTRAINT "LicenceDocument_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LicenceReview" ADD CONSTRAINT "LicenceReview_licenceId_fkey" FOREIGN KEY ("licenceId") REFERENCES "LicenceRecord"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LicenceReview" ADD CONSTRAINT "LicenceReview_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Entitlement" ADD CONSTRAINT "Entitlement_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Entitlement" ADD CONSTRAINT "Entitlement_grantedById_fkey" FOREIGN KEY ("grantedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Entitlement" ADD CONSTRAINT "Entitlement_publicationId_fkey" FOREIGN KEY ("publicationId") REFERENCES "Publication"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Entitlement" ADD CONSTRAINT "Entitlement_sourceOrderId_fkey" FOREIGN KEY ("sourceOrderId") REFERENCES "CommerceOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntitlementHistory" ADD CONSTRAINT "EntitlementHistory_entitlementId_fkey" FOREIGN KEY ("entitlementId") REFERENCES "Entitlement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntitlementHistory" ADD CONSTRAINT "EntitlementHistory_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReaderAssetJob" ADD CONSTRAINT "ReaderAssetJob_publicationId_fkey" FOREIGN KEY ("publicationId") REFERENCES "Publication"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReaderAssetJob" ADD CONSTRAINT "ReaderAssetJob_publicationVersionId_fkey" FOREIGN KEY ("publicationVersionId") REFERENCES "PublicationVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PublicationAsset" ADD CONSTRAINT "PublicationAsset_publicationVersionId_fkey" FOREIGN KEY ("publicationVersionId") REFERENCES "PublicationVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReadingSession" ADD CONSTRAINT "ReadingSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReadingSession" ADD CONSTRAINT "ReadingSession_publicationId_fkey" FOREIGN KEY ("publicationId") REFERENCES "Publication"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReadingSession" ADD CONSTRAINT "ReadingSession_publicationVersionId_fkey" FOREIGN KEY ("publicationVersionId") REFERENCES "PublicationVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReadingSession" ADD CONSTRAINT "ReadingSession_publicationLicenceId_fkey" FOREIGN KEY ("publicationLicenceId") REFERENCES "LicenceRecord"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReadingSession" ADD CONSTRAINT "ReadingSession_authSessionId_fkey" FOREIGN KEY ("authSessionId") REFERENCES "UserSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReadingProgress" ADD CONSTRAINT "ReadingProgress_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReadingProgress" ADD CONSTRAINT "ReadingProgress_publicationId_fkey" FOREIGN KEY ("publicationId") REFERENCES "Publication"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReadingProgress" ADD CONSTRAINT "ReadingProgress_publicationVersionId_fkey" FOREIGN KEY ("publicationVersionId") REFERENCES "PublicationVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bookmark" ADD CONSTRAINT "Bookmark_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bookmark" ADD CONSTRAINT "Bookmark_publicationId_fkey" FOREIGN KEY ("publicationId") REFERENCES "Publication"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bookmark" ADD CONSTRAINT "Bookmark_publicationVersionId_fkey" FOREIGN KEY ("publicationVersionId") REFERENCES "PublicationVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Highlight" ADD CONSTRAINT "Highlight_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Highlight" ADD CONSTRAINT "Highlight_publicationId_fkey" FOREIGN KEY ("publicationId") REFERENCES "Publication"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Highlight" ADD CONSTRAINT "Highlight_publicationVersionId_fkey" FOREIGN KEY ("publicationVersionId") REFERENCES "PublicationVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReadingNote" ADD CONSTRAINT "ReadingNote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReadingNote" ADD CONSTRAINT "ReadingNote_publicationId_fkey" FOREIGN KEY ("publicationId") REFERENCES "Publication"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReadingNote" ADD CONSTRAINT "ReadingNote_publicationVersionId_fkey" FOREIGN KEY ("publicationVersionId") REFERENCES "PublicationVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserSession" ADD CONSTRAINT "UserSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuthToken" ADD CONSTRAINT "AuthToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommerceOrder" ADD CONSTRAINT "CommerceOrder_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "CommerceOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_publicationId_fkey" FOREIGN KEY ("publicationId") REFERENCES "Publication"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_publicationVersionId_fkey" FOREIGN KEY ("publicationVersionId") REFERENCES "PublicationVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_licenceId_fkey" FOREIGN KEY ("licenceId") REFERENCES "LicenceRecord"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_authorUserId_fkey" FOREIGN KEY ("authorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentAttempt" ADD CONSTRAINT "PaymentAttempt_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "CommerceOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "CommerceOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_paymentAttemptId_fkey" FOREIGN KEY ("paymentAttemptId") REFERENCES "PaymentAttempt"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Royalty" ADD CONSTRAINT "Royalty_orderItemId_fkey" FOREIGN KEY ("orderItemId") REFERENCES "OrderItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Royalty" ADD CONSTRAINT "Royalty_authorUserId_fkey" FOREIGN KEY ("authorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Royalty" ADD CONSTRAINT "Royalty_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payout" ADD CONSTRAINT "Payout_authorUserId_fkey" FOREIGN KEY ("authorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payout" ADD CONSTRAINT "Payout_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayoutLine" ADD CONSTRAINT "PayoutLine_payoutId_fkey" FOREIGN KEY ("payoutId") REFERENCES "Payout"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayoutLine" ADD CONSTRAINT "PayoutLine_royaltyId_fkey" FOREIGN KEY ("royaltyId") REFERENCES "Royalty"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationPreference" ADD CONSTRAINT "NotificationPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Appended to any schema-generated baseline: CHECK constraints, partial indexes and
-- foreign keys that Prisma cannot derive from schema.prisma.
ALTER TABLE "ReaderAssetJob" ADD CONSTRAINT "ReaderAssetJob_attempts_check" CHECK ("attempts" BETWEEN 0 AND 5);
ALTER TABLE "PublicationAsset" ADD CONSTRAINT "PublicationAsset_sequence_size_check" CHECK ("sequence" >= 1 AND "sizeBytes" > 0);
ALTER TABLE "PublicationAsset" ADD CONSTRAINT "PublicationAsset_checksum_check" CHECK ("checksumSha256" ~ '^[0-9a-f]{64}$');
ALTER TABLE "PublicationAsset" ADD CONSTRAINT "PublicationAsset_kind_mime_check" CHECK (("kind" = 'PDF_PAGE'::"ReaderAssetKind" AND "mimeType" = 'image/png') OR ("kind" = 'EPUB_CHAPTER'::"ReaderAssetKind" AND "mimeType" = 'text/plain'));
ALTER TABLE "ReadingSession" ADD CONSTRAINT "ReadingSession_token_hash_check" CHECK ("tokenHash" ~ '^[0-9a-f]{64}$');
ALTER TABLE "ReadingProgress" ADD CONSTRAINT "ReadingProgress_progressBasisPoints_check" CHECK ("progressBasisPoints" BETWEEN 0 AND 10000);
ALTER TABLE "ReadingProgress" ADD CONSTRAINT "ReadingProgress_currentAssetSequence_check" CHECK ("currentAssetSequence" >= 1);
ALTER TABLE "Bookmark" ADD CONSTRAINT "Bookmark_assetSequence_check" CHECK ("assetSequence" >= 1);
ALTER TABLE "Highlight" ADD CONSTRAINT "Highlight_offsets_check" CHECK ("assetSequence" >= 1 AND "startOffset" >= 0 AND "endOffset" > "startOffset");
ALTER TABLE "ReadingNote" ADD CONSTRAINT "ReadingNote_assetSequence_check" CHECK ("assetSequence" >= 1);
ALTER TABLE "PaymentAttempt" ADD CONSTRAINT "PaymentAttempt_amount_check" CHECK ("amountMinor">0);
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_amount_check" CHECK ("amountMinor">0);
ALTER TABLE "Royalty" ADD CONSTRAINT "Royalty_amounts_check" CHECK ("grossMinor">0 AND "platformCommissionMinor">=0 AND "refundedMinor">=0 AND "refundedMinor"<="grossMinor" AND "netMinor">=0);
ALTER TABLE "Payout" ADD CONSTRAINT "Payout_amount_check" CHECK ("amountMinor">0);
ALTER TABLE "PayoutLine" ADD CONSTRAINT "PayoutLine_amount_check" CHECK ("amountMinor">0);
ALTER TABLE "PublicationReview" ADD CONSTRAINT "PublicationReview_rating_check" CHECK ("rating" BETWEEN 1 AND 5);
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_emailAttempts_check" CHECK ("emailAttempts" >= 0);
ALTER TABLE "CommerceOrder" ADD CONSTRAINT "CommerceOrder_amounts_check" CHECK ("subtotalMinor">0 AND "platformCommissionMinor">=0 AND "authorEarningsMinor">=0 AND "sellerProceedsMinor">=0 AND "platformCommissionMinor"+"authorEarningsMinor"+"sellerProceedsMinor"="subtotalMinor");
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_amounts_check" CHECK ("unitPriceMinor">0 AND "platformCommissionBps" BETWEEN 0 AND 10000 AND "commissionMinor">=0 AND "authorEarningsMinor">=0 AND "sellerProceedsMinor">=0 AND "commissionMinor"+"authorEarningsMinor"+"sellerProceedsMinor"="unitPriceMinor");
ALTER TABLE "TransferSettlement" ADD CONSTRAINT "TransferSettlement_status_check" CHECK ("status" IN ('HELD','PAID','REVERSED','REVIEW'));
ALTER TABLE "TransferSettlement" ADD CONSTRAINT "TransferSettlement_amounts_check" CHECK ("authorRoyaltyMinor">=0 AND "platformFeeMinor">=0 AND "sellerProceedsMinor">=0 AND "authorRoyaltyMinor"+"platformFeeMinor"+"sellerProceedsMinor"="grossMinor");
CREATE UNIQUE INDEX "TransferListing_one_open_per_entitlement" ON "TransferListing"("entitlementId") WHERE "status" IN ('LISTED','REQUESTED','AWAITING_PAYMENT');
ALTER TABLE "TransferListing" ADD CONSTRAINT "TransferListing_entitlementId_fkey" FOREIGN KEY ("entitlementId") REFERENCES "Entitlement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TransferListing" ADD CONSTRAINT "TransferListing_sellerUserId_fkey" FOREIGN KEY ("sellerUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TransferListing" ADD CONSTRAINT "TransferListing_publicationId_fkey" FOREIGN KEY ("publicationId") REFERENCES "Publication"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TransferRequest" ADD CONSTRAINT "TransferRequest_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "TransferListing"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TransferRequest" ADD CONSTRAINT "TransferRequest_buyerUserId_fkey" FOREIGN KEY ("buyerUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TransferRequest" ADD CONSTRAINT "TransferRequest_sellerUserId_fkey" FOREIGN KEY ("sellerUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TransferRequest" ADD CONSTRAINT "TransferRequest_entitlementId_fkey" FOREIGN KEY ("entitlementId") REFERENCES "Entitlement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TransferRequest" ADD CONSTRAINT "TransferRequest_publicationId_fkey" FOREIGN KEY ("publicationId") REFERENCES "Publication"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TransferAudit" ADD CONSTRAINT "TransferAudit_transferId_fkey" FOREIGN KEY ("transferId") REFERENCES "TransferRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TransferAudit" ADD CONSTRAINT "TransferAudit_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PublicationReview" ADD CONSTRAINT "PublicationReview_publicationId_fkey" FOREIGN KEY ("publicationId") REFERENCES "Publication"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PublicationReview" ADD CONSTRAINT "PublicationReview_reviewerUserId_fkey" FOREIGN KEY ("reviewerUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PublicationReview" ADD CONSTRAINT "PublicationReview_entitlementId_fkey" FOREIGN KEY ("entitlementId") REFERENCES "Entitlement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ReviewReport" ADD CONSTRAINT "ReviewReport_reviewId_fkey" FOREIGN KEY ("reviewId") REFERENCES "PublicationReview"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ReviewReport" ADD CONSTRAINT "ReviewReport_reporterUserId_fkey" FOREIGN KEY ("reporterUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ReviewReport" ADD CONSTRAINT "ReviewReport_moderatorUserId_fkey" FOREIGN KEY ("moderatorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "UserReport" ADD CONSTRAINT "UserReport_targetUserId_fkey" FOREIGN KEY ("targetUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "UserReport" ADD CONSTRAINT "UserReport_reporterUserId_fkey" FOREIGN KEY ("reporterUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "UserReport" ADD CONSTRAINT "UserReport_moderatorUserId_fkey" FOREIGN KEY ("moderatorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ModerationAction" ADD CONSTRAINT "ModerationAction_moderatorUserId_fkey" FOREIGN KEY ("moderatorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TransferSettlement" ADD CONSTRAINT "TransferSettlement_transferId_fkey" FOREIGN KEY ("transferId") REFERENCES "TransferRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TransferSettlement" ADD CONSTRAINT "TransferSettlement_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "CommerceOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TransferSettlement" ADD CONSTRAINT "TransferSettlement_sellerUserId_fkey" FOREIGN KEY ("sellerUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
