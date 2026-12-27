import { postEntry } from './wallet-ledger';
import { creditReward } from './buyer-reward';
// Resale money split and ownership settlement. Only type imports and pure helpers here,
// so the ownership rules can be tested without a database.
import type { Prisma } from '@prisma/client';
import { publicationGrantBlockReason } from '../entitlements/entitlement-policy';

export const RESALE_RESERVATION_MS = 15 * 60 * 1000;

export type ResaleConfig = { authorRoyaltyBps: number; platformFeeBps: number };

/** Returns null unless resale is explicitly enabled AND both rates are valid. */
export function resaleConfig(env: Record<string, string | undefined>): ResaleConfig | null {
  if (env.FOLIO_RESALE_ENABLED !== 'true') return null;
  const parse = (v: string | undefined) => (v && /^(0|[1-9]\d{0,3})$/.test(v) ? Number(v) : null);
  const authorRoyaltyBps = parse(env.FOLIO_RESALE_AUTHOR_ROYALTY_BPS);
  const platformFeeBps = parse(env.FOLIO_RESALE_PLATFORM_FEE_BPS);
  if (authorRoyaltyBps === null || platformFeeBps === null || authorRoyaltyBps + platformFeeBps >= 10_000) return null;
  return { authorRoyaltyBps, platformFeeBps };
}

/** Integer paise split. Rounding remainders go to the seller, so the parts always equal the price. */
export function splitResale(priceMinor: bigint, config: ResaleConfig & { sellerShareBps?: number; buyerRewardBps?: number }) {
  if (priceMinor <= 0n) throw new Error('Resale price must be positive.');
  const authorRoyaltyMinor = (priceMinor * BigInt(config.authorRoyaltyBps)) / 10_000n;
  const platformFeeMinor = (priceMinor * BigInt(config.platformFeeBps)) / 10_000n;
  // Shares set by the admin. Folio takes the remainder, including rounding.
  if (config.sellerShareBps !== undefined) {
    const sellerProceedsMinor = (priceMinor * BigInt(config.sellerShareBps)) / 10_000n;
    const buyerRewardMinor = (priceMinor * BigInt(config.buyerRewardBps ?? 0)) / 10_000n;
    return { authorRoyaltyMinor, sellerProceedsMinor, buyerRewardMinor, platformFeeMinor: priceMinor - authorRoyaltyMinor - sellerProceedsMinor - buyerRewardMinor };
  }
  return { authorRoyaltyMinor, platformFeeMinor, sellerProceedsMinor: priceMinor - authorRoyaltyMinor - platformFeeMinor };
}

type ResaleOrder = {
  id: string;
  userId: string;
  item: {
    id: string; publicationId: string; publicationVersionId: string; licenceId: string; authorUserId: string;
    titleSnapshot: string; unitPriceMinor: bigint; commissionMinor: bigint; authorEarningsMinor: bigint;
    sellerProceedsMinor: bigint; buyerRewardMinor?: bigint; currency: string;
  };
};

/**
 * Moves reading ownership from seller to buyer. MUST run inside the serializable
 * transaction that records a provider-verified captured payment. All eligibility
 * checks happen before the first ownership write; any later failure throws and rolls back.
 */
export async function settleResale(tx: Prisma.TransactionClient, order: ResaleOrder, paymentId: string, now = new Date()): Promise<{ granted: boolean; reason: string | null }> {
  const db = tx as any;
  const { item } = order;
  const request = await db.transferRequest.findFirst({ where: { orderId: order.id } });
  if (!request || request.status !== 'AWAITING_PAYMENT') return { granted: false, reason: 'The resale reservation had lapsed when payment was captured.' };

  const reject = async (reason: string) => {
    await db.transferRequest.update({ where: { id: request.id }, data: { status: 'REJECTED' } });
    await db.transferListing.updateMany({ where: { id: request.listingId, status: 'AWAITING_PAYMENT' }, data: { status: 'REJECTED', reservedUntil: null } });
    await db.transferAudit.create({ data: { transferId: request.id, action: 'SETTLEMENT_REJECTED', reason } });
    return { granted: false, reason };
  };

  if (request.buyerUserId !== order.userId || request.publicationId !== item.publicationId || request.amountMinor !== item.unitPriceMinor) return reject('The order does not match the resale request.');
  const listing = await db.transferListing.findUnique({ where: { id: request.listingId } });
  if (!listing || listing.status !== 'AWAITING_PAYMENT') return reject('The listing is no longer reserved.');

  const seller = await db.entitlement.findUnique({ where: { id: request.entitlementId } });
  if (!seller || seller.userId !== request.sellerUserId || seller.status !== 'ACTIVE' || (seller.expiresAt && seller.expiresAt <= now)) return reject('The seller no longer holds an active entitlement.');
  for (const userId of [request.sellerUserId, order.userId]) {
    const user = await db.user.findUnique({ where: { id: userId } });
    if (!user || user.status !== 'ACTIVE') return reject('A party to the transfer is not an active account.');
  }
  if (seller.sourceOrderId) {
    const source = await db.commerceOrder.findUnique({ where: { id: seller.sourceOrderId } });
    if (!source || source.status !== 'PAID') return reject('The seller’s original purchase has a refund or payment issue.');
  }
  const publication = await db.publication.findUnique({
    where: { id: item.publicationId },
    include: {
      creator: { select: { status: true } },
      publishedVersion: { include: { originalFile: { select: { status: true } } } },
      publishedLicence: { include: { rights: { select: { rightType: true, allowed: true } } } },
    },
  });
  const block = publication ? publicationGrantBlockReason(publication, now) : 'Publication is no longer available.';
  if (block) return reject(block);
  if (publication.publishedVersionId !== item.publicationVersionId || publication.publishedLicenceId !== item.licenceId) return reject('The edition or licence changed during checkout.');
  if (!publication.publishedLicence.rights.some((r: { rightType: string; allowed: boolean }) => r.rightType === 'RESALE' && r.allowed)) return reject('The current licence does not permit resale.');

  const buyer = await db.entitlement.findUnique({ where: { userId_publicationId: { userId: order.userId, publicationId: item.publicationId } } });
  if (buyer && !['EXPIRED', 'TRANSFERRED'].includes(buyer.status)) return reject('The buyer already has an entitlement record for this publication.');

  // Ownership writes start here.
  const moved = await db.entitlement.updateMany({ where: { id: seller.id, userId: request.sellerUserId, status: 'ACTIVE' }, data: { status: 'TRANSFERRED' } });
  if (moved.count !== 1) throw new Error('Seller entitlement changed during settlement.');
  await db.readingSession.updateMany({ where: { userId: request.sellerUserId, publicationId: item.publicationId, revokedAt: null }, data: { revokedAt: now } });

  const grant = { status: 'ACTIVE', sourceType: 'TRANSFER', sourceOrderId: order.id, grantedAt: now, expiresAt: seller.expiresAt ?? null, revokedAt: null, revocationReason: null, suspendedAt: null, suspensionReason: null };
  const granted = buyer
    ? await db.entitlement.update({ where: { id: buyer.id }, data: grant })
    : await db.entitlement.create({ data: { userId: order.userId, publicationId: item.publicationId, ...grant } });
  await db.entitlementHistory.create({ data: { entitlementId: seller.id, actorUserId: request.sellerUserId, action: 'TRANSFERRED_OUT', reason: 'Resale completed after captured payment.', metadata: { transferId: request.id, orderId: order.id } } });
  await db.entitlementHistory.create({ data: { entitlementId: granted.id, actorUserId: order.userId, action: 'TRANSFERRED_IN', reason: 'Resale completed after captured payment.', metadata: { transferId: request.id, orderId: order.id, paymentId } } });

  await db.transferRequest.update({ where: { id: request.id }, data: { status: 'SETTLED', settledAt: now } });
  await db.transferListing.update({ where: { id: listing.id }, data: { status: 'SETTLED', reservedUntil: null } });
  await db.transferSettlement.create({ data: {
    transferId: request.id, orderId: order.id, sellerUserId: request.sellerUserId, sellerSourceOrderId: seller.sourceOrderId ?? null,
    grossMinor: item.unitPriceMinor, authorRoyaltyMinor: item.authorEarningsMinor, platformFeeMinor: item.commissionMinor,
    sellerProceedsMinor: item.sellerProceedsMinor, currency: item.currency, status: 'PAID',
  } });
  await creditReward(tx, order.userId, order.id, item.buyerRewardMinor ?? 0n);
  if (item.sellerProceedsMinor > 0n) await postEntry(tx, { userId: request.sellerUserId, category: 'REWARD', amountMinor: item.sellerProceedsMinor, reason: 'Coins from your resale', idempotencyKey: `seller:${order.id}` });
  await db.transferAudit.create({ data: { transferId: request.id, actorUserId: order.userId, action: 'SETTLED', metadata: { orderId: order.id, paymentId } } });
  await db.royalty.create({ data: { orderItemId: item.id, authorUserId: item.authorUserId, grossMinor: item.unitPriceMinor, platformCommissionMinor: item.commissionMinor, netMinor: item.authorEarningsMinor, currency: item.currency, status: 'ACCRUED' } });

  const notify = (userId: string, type: string, title: string, message: string, href: string) =>
    db.notification.create({ data: { userId, type, title, message, href, metadata: { orderId: order.id, transferId: request.id }, emailStatus: 'PENDING', emailNextAttemptAt: now } });
  await notify(order.userId, 'PURCHASE_CONFIRMED', 'Your book is ready', `“${item.titleSnapshot}” is now in your library.`, '/library');
  await notify(request.sellerUserId, 'SYSTEM', 'Your resale is complete', `“${item.titleSnapshot}” was transferred to its new owner. Your Folio Coins are in your wallet.`, '/library');
  await notify(item.authorUserId, 'SYSTEM', 'Resale royalty earned', `A resale of “${item.titleSnapshot}” was completed.`, '/payments/earnings');
  return { granted: true, reason: null };
}
