import { ConflictException, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { releaseCoins } from './coin-redemption';

/** Must run inside a serializable transaction with the order and royalty rows locked. All checks come before any write. */
export async function reverseGiftOrder(tx: Prisma.TransactionClient, orderId: string, reason: string, actorUserId: string, now = new Date()) {
  const db = tx as any;
  const order = await db.commerceOrder.findUnique({ where: { id: orderId }, include: { items: { include: { royalty: true } } } });
  if (!order || !order.orderNumber.startsWith('FOL-G')) throw new NotFoundException('Gift order not found.');
  if (order.status === 'REFUNDED') return { orderId, status: 'REFUNDED', changed: false };
  if (order.status !== 'PAID') throw new ConflictException('Only a completed gift can be reversed.');
  const item = order.items[0];
  if (['PAYOUT_PENDING', 'PAID'].includes(item.royalty?.status)) throw new ConflictException('The author has been paid or a payout is prepared. Resolve that first.');
  const entitlement = await db.entitlement.findFirst({ where: { sourceOrderId: orderId, publicationId: item.publicationId } });
  if (!entitlement || !['ACTIVE', 'SUSPENDED'].includes(entitlement.status)) throw new ConflictException('The recipient no longer holds this copy, for example because it was resold.');
  if (await db.transferListing.findFirst({ where: { entitlementId: entitlement.id, status: 'AWAITING_PAYMENT', reservedUntil: { gt: now } } })) throw new ConflictException('A buyer is paying for this copy. Retry after the reservation ends.');

  await db.transferListing.updateMany({ where: { entitlementId: entitlement.id, status: { in: ['LISTED', 'AWAITING_PAYMENT'] } }, data: { status: 'CANCELLED', reservedUntil: null } });
  await releaseCoins(tx, orderId);
  if (item.royalty) await db.royalty.update({ where: { id: item.royalty.id }, data: { status: 'REVERSED', refundedMinor: item.royalty.grossMinor, netMinor: 0n } });
  await db.entitlement.update({ where: { id: entitlement.id }, data: { status: 'REVOKED', revokedAt: now, revocationReason: 'The gift was reversed.', suspendedAt: null, suspensionReason: null } });
  await db.entitlementHistory.create({ data: { entitlementId: entitlement.id, actorUserId, action: 'PAYMENT_REFUNDED', reason: 'Gift reversed by an administrator.', metadata: { orderId } } });
  await db.readingSession.updateMany({ where: { userId: entitlement.userId, publicationId: item.publicationId, revokedAt: null }, data: { revokedAt: now } });
  await db.commerceOrder.update({ where: { id: orderId }, data: { status: 'REFUNDED', failureReason: null } });
  for (const [userId, title, message] of [[order.userId, 'Gift reversed', `Your coins for “${item.titleSnapshot}” were returned.`], [entitlement.userId, 'A gift was withdrawn', `“${item.titleSnapshot}” was removed from your library.`]]) {
    await db.notification.create({ data: { userId, type: 'SYSTEM', title, message, href: '/library', metadata: { orderId, reason }, emailStatus: 'PENDING', emailNextAttemptAt: now } });
  }
  return { orderId, status: 'REFUNDED', changed: true };
}
