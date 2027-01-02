import { reverseReward } from '../transfers/buyer-reward';
import { latestPolicy, royaltyFor } from '../transfers/policy-store';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { randomUUID, createHash } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { publicationGrantBlockReason } from '../entitlements/entitlement-policy';
import { CreateCheckoutDto } from './dto/create-checkout.dto';
import { CreateRefundDto } from './dto/create-refund.dto';
import { CreatePayoutDto } from './dto/create-payout.dto';
import { MarkPayoutPaidDto } from './dto/mark-payout-paid.dto';
import { reverseGiftOrder } from '../transfers/gift-reversal';
import { getSplits } from './split-settings';
import { commissionFor, proportionalNet, toSafeProviderAmount } from './payment.math';
import { assertNotOwnAccount } from '../security/own-account';
import { RazorpayProvider } from './razorpay.provider';
import { RESALE_RESERVATION_MS, resaleConfig, settleResale, splitResale } from '../transfers/resale';
import { isCapturedPaymentState } from './payment-state';
import { redeemableMinor, reserveCoins, releaseCoins, holdCoins, coinsReleased } from '../transfers/coin-redemption';
import { postEntry } from '../transfers/wallet-ledger';

type ProviderPayment = { id: string; order_id: string; amount: number; currency: string; status: string; error_code?: string; error_description?: string };
type WebhookBody = { event?: string; payload?: { payment?: { entity?: ProviderPayment }; order?: { entity?: { id?: string } }; refund?: { entity?: { id?: string; payment_id?: string; receipt?: string; status?: string; amount?: number; currency?: string } } } };

const UNPAID: ('PROVIDER_CREATING' | 'PROVIDER_ERROR' | 'AWAITING_PAYMENT')[] & string[] = ['PROVIDER_CREATING', 'PROVIDER_ERROR', 'AWAITING_PAYMENT'];
type OpenOrder = Prisma.CommerceOrderGetPayload<{ include: { items: true } }>;
const derivedKey = (...parts: (string | number | bigint)[]) => {
  const h = createHash('sha256').update(parts.join('|')).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
};

@Injectable()
export class PaymentsService {
  constructor(private readonly prisma: PrismaService, private readonly razorpay: RazorpayProvider) {}

  async createCheckout(userId: string, dto: CreateCheckoutDto) {
    if (!this.razorpay.isConfigured()) throw new ServiceUnavailableException('Payment processing is not configured.');
    const commissionBps = getSplits().freshFolioBps;

    const prepared = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`
  WITH lock_result AS MATERIALIZED (
    SELECT pg_advisory_xact_lock(hashtextextended(${`${userId}:${dto.publicationId}:checkout`}, 0))
  )
  SELECT 1 AS locked FROM lock_result
`);
      const sameBook = (order: { isResale: boolean; items: { publicationId: string }[] }) => !order.isResale && order.items.some((item) => item.publicationId === dto.publicationId);
      const findByKey = (idempotencyKey: string) => tx.commerceOrder.findUnique({ where: { userId_idempotencyKey: { userId, idempotencyKey } }, include: { items: true } });
      let key = dto.idempotencyKey;
      let keyed = await findByKey(key);
      if (keyed && !sameBook(keyed)) throw new ConflictException('This idempotency key was already used for another purchase.');
      // Settled or closed orders are returned as they are. Only unpaid ones are compared with today's terms.
      if (keyed && !UNPAID.includes(keyed.status)) return { order: keyed, shouldCreateProviderOrder: false };

      const publication = await tx.publication.findUnique({
        where: { id: dto.publicationId },
        include: {
          creator: { select: { id: true, status: true } },
          publishedVersion: { include: { originalFile: { select: { status: true } } } },
          publishedLicence: { include: { rights: { select: { rightType: true, allowed: true } } } },
        },
      });
      if (!publication) throw new NotFoundException('Publication not found.');
      const block = publicationGrantBlockReason(publication, new Date());
      if (block) throw new ForbiddenException(block);
      if (publication.priceMinor === null || publication.priceMinor <= 0n) throw new BadRequestException('Only paid publications can enter checkout.');
      if (publication.currency !== 'INR') throw new BadRequestException('The initial FOLIO checkout integration supports INR publications only.');
      toSafeProviderAmount(publication.priceMinor);

      const existingEntitlement = await tx.entitlement.findUnique({ where: { userId_publicationId: { userId, publicationId: publication.id } }, select: { status: true } });
      if (existingEntitlement && !['EXPIRED', 'TRANSFERRED'].includes(existingEntitlement.status)) throw new ConflictException('This account already has an entitlement or a restricted entitlement for this publication. Contact FOLIO support before purchasing again.');

      const price = publication.priceMinor;
      const requestedCoinMinor = dto.coinMinor ? BigInt(dto.coinMinor) : 0n;
      if (requestedCoinMinor < 0n) throw new BadRequestException('Coin amount must not be negative.');
      const coinBalance = async () => (await tx.walletEntry.aggregate({ where: { userId, category: 'REWARD' }, _sum: { amountMinor: true } }))._sum.amountMinor ?? 0n;

      // An unpaid order is reused only if it still matches the price, edition, licence, split and coin choice.
      const reusable = async (order: OpenOrder) => {
        const item = order.items[0];
        const inFlight = order.status === 'PROVIDER_CREATING' && !!order.createdAt && Date.now() - order.createdAt.getTime() < 5 * 60_000;
        if (order.status !== 'AWAITING_PAYMENT' && !inFlight) return false;
        if (!item || item.unitPriceMinor !== price || item.publicationVersionId !== publication.publishedVersion!.id
          || item.licenceId !== publication.publishedLicence!.id || item.platformCommissionBps !== commissionBps) return false;
        const held = order.coinUsedMinor ?? 0n;
        if (held > 0n && await coinsReleased(tx, order.id)) return false;
        return held === redeemableMinor(price, await coinBalance() + held, requestedCoinMinor);
      };
      // A stale order keeps its key, so the same request moves on to a key derived from it and today's terms.
      while (keyed) {
        if (!UNPAID.includes(keyed.status) || await reusable(keyed)) return { order: keyed, shouldCreateProviderOrder: false };
        key = derivedKey(key, price, publication.publishedVersion!.id, publication.publishedLicence!.id, commissionBps, requestedCoinMinor);
        keyed = await findByKey(key);
      }
      const open = await tx.commerceOrder.findMany({
        where: { userId, isResale: false, status: { in: UNPAID }, items: { some: { publicationId: dto.publicationId } } },
        include: { items: true }, orderBy: { createdAt: 'desc' }, take: 20,
      });
      for (const order of open) if (await reusable(order)) return { order, shouldCreateProviderOrder: false };
      // Older orders stay open so a late payment still settles. Only their coins go back; capture takes them again.
      for (const order of open) if ((order.coinUsedMinor ?? 0n) > 0n) await releaseCoins(tx, order.id);

      const commission = commissionFor(price, commissionBps);
      const balanceMinor = await coinBalance();
      const coinUsedMinor = redeemableMinor(publication.priceMinor, balanceMinor, requestedCoinMinor);
      const authorEarnings = publication.priceMinor - commission;
      const id = randomUUID();
      const orderNumber = `FOL-${randomUUID().replace(/-/g, '').slice(0, 20).toUpperCase()}`;
      const order = await tx.commerceOrder.create({
        data: {
          id, orderNumber, userId, status: 'PROVIDER_CREATING', provider: 'RAZORPAY', idempotencyKey: key,
          currency: 'INR', subtotalMinor: publication.priceMinor, platformCommissionMinor: commission, authorEarningsMinor: authorEarnings,
          coinUsedMinor,
          items: { create: {
            publicationId: publication.id, publicationVersionId: publication.publishedVersion!.id,
            licenceId: publication.publishedLicence!.id, authorUserId: publication.creatorId,
            titleSnapshot: publication.title, unitPriceMinor: publication.priceMinor,
            platformCommissionBps: commissionBps, commissionMinor: commission, authorEarningsMinor: authorEarnings, currency: 'INR',
          } },
        }, include: { items: true },
      });
      await reserveCoins(tx, userId, order.id, coinUsedMinor);
      await this.writeAudit(tx, userId, 'CHECKOUT_ORDER_CREATED', 'CommerceOrder', order.id, { orderNumber, publicationId: publication.id, amountMinor: publication.priceMinor.toString(), currency: 'INR', commissionMinor: commission.toString() });
      return { order, shouldCreateProviderOrder: true };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    return this.openProviderOrder(userId, prepared);
  }

  /** Orders with captured money that an administrator may still refund. */
  async listRefundableOrders() {
    const rows = await this.prisma.commerceOrder.findMany({
      where: { status: { in: ['PAID', 'PARTIALLY_REFUNDED'] }, payments: { some: { status: { in: ['CAPTURED', 'PARTIALLY_REFUNDED'] } } } },
      orderBy: { createdAt: 'desc' }, take: 100,
      select: { id: true, orderNumber: true, status: true, failureReason: true, createdAt: true, user: { select: { email: true } }, items: { select: { titleSnapshot: true } }, payments: { where: { status: { in: ['CAPTURED', 'PARTIALLY_REFUNDED'] } }, orderBy: { capturedAt: 'desc' }, take: 1, select: { amountMinor: true } }, refunds: { where: { status: { in: ['SUBMISSION_UNKNOWN', 'PENDING', 'PROCESSED'] } }, select: { amountMinor: true } } },
    });
    return rows.map((r) => ({ id: r.id, orderNumber: r.orderNumber, status: r.status, needsReview: r.failureReason, email: r.user.email, title: r.items[0]?.titleSnapshot ?? '', createdAt: r.createdAt,
      remainingMinor: ((r.payments[0]?.amountMinor ?? 0n) - r.refunds.reduce((sum, x) => sum + x.amountMinor, 0n)).toString() }));
  }

  // Gifting is retired. These two stay so past gift orders can still be audited and reversed.
  async listGifts() {
    const rows = await this.prisma.commerceOrder.findMany({
      where: { orderNumber: { startsWith: 'FOL-G' } }, orderBy: { createdAt: 'desc' }, take: 100,
      select: { id: true, orderNumber: true, userId: true, giftRecipientId: true, status: true, subtotalMinor: true, createdAt: true, items: { select: { titleSnapshot: true } } },
    });
    const userIds = [...new Set(rows.flatMap((row) => [row.userId, row.giftRecipientId].filter((id): id is string => !!id)))];
    const users = await this.prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, email: true } });
    return rows.map((row) => ({ id: row.id, orderNumber: row.orderNumber, status: row.status, amountMinor: row.subtotalMinor.toString(), createdAt: row.createdAt, title: row.items[0]?.titleSnapshot ?? '', sender: users.find((user) => user.id === row.userId)?.email ?? '', recipient: users.find((user) => user.id === row.giftRecipientId)?.email ?? '' }));
  }

  async getMyGifts(userId: string) {
    const histories = await this.prisma.entitlementHistory.findMany({
      where: { OR: [{ actorUserId: userId }, { entitlement: { userId } }], action: { in: ['PURCHASE_GRANTED', 'GIFT_GRANTED', 'PAYMENT_REFUNDED', 'GIFT_REVERSED'] } },
      orderBy: { createdAt: 'desc' }, take: 200,
      include: { entitlement: { include: { publication: { select: { title: true } }, user: { select: { id: true } } } } },
    });
    const orderIds = histories.map((history) => (history.metadata as any)?.orderId).filter((id): id is string => !!id);
    const orders = orderIds.length ? await this.prisma.commerceOrder.findMany({
      where: { id: { in: orderIds } }, select: { id: true, status: true, subtotalMinor: true, items: { select: { titleSnapshot: true } } },
    }) : [];
    const counterpartIds = histories.map((history) => history.actorUserId === userId ? history.entitlement.userId : history.actorUserId).filter((id): id is string => !!id);
    const profiles = counterpartIds.length ? await this.prisma.userProfile.findMany({ where: { userId: { in: [...new Set(counterpartIds)] } }, select: { userId: true, displayName: true } }) : [];
    return histories.map((history) => {
      const orderId = (history.metadata as any)?.orderId;
      const order = orders.find((row) => row.id === orderId);
      const direction = history.actorUserId === userId ? 'SENT' : 'RECEIVED';
      const counterpartId = direction === 'SENT' ? history.entitlement.userId : history.actorUserId;
      return {
        orderId: orderId ?? '', direction, name: profiles.find((profile) => profile.userId === counterpartId)?.displayName ?? 'FOLIO reader',
        title: order?.items[0]?.titleSnapshot ?? history.entitlement.publication?.title ?? '',
        amountMinor: (order?.subtotalMinor ?? 0n).toString(),
        reversed: ['PAYMENT_REFUNDED', 'GIFT_REVERSED'].includes(history.action) || order?.status === 'REFUNDED',
      };
    });
  }

  async createGiftCheckout(senderId: string, dto: { recipientUserId: string; publicationId: string; idempotencyKey: string }) {
    if (!this.razorpay.isConfigured()) throw new ServiceUnavailableException('Payment processing is not configured.');
    const commissionBps = getSplits().freshFolioBps;
    const prepared = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`WITH lock_result AS MATERIALIZED (SELECT pg_advisory_xact_lock(hashtextextended(${`${senderId}:${dto.publicationId}:gift:${dto.recipientUserId}`}, 0))) SELECT 1 AS locked FROM lock_result`);
      const keyed = await tx.commerceOrder.findUnique({
        where: { userId_idempotencyKey: { userId: senderId, idempotencyKey: dto.idempotencyKey } },
        include: { items: true },
      });
      if (keyed) {
        if (keyed.giftRecipientId !== dto.recipientUserId) throw new ConflictException('This idempotency key was already used for another gift.');
        if (!UNPAID.includes(keyed.status) && keyed.status !== 'PAID') throw new ConflictException('This gift idempotency key has already been closed.');
        if (keyed.status === 'AWAITING_PAYMENT' && keyed.providerOrderId) return { order: keyed, shouldCreateProviderOrder: false };
        if (keyed.status === 'PAID') return { order: keyed, shouldCreateProviderOrder: false };
        return { order: keyed, shouldCreateProviderOrder: true };
      }
      if (dto.recipientUserId === senderId) throw new ForbiddenException('You cannot gift a book to yourself.');
      const recipient = await tx.user.findUnique({ where: { id: dto.recipientUserId }, select: { id: true, status: true } });
      if (!recipient || recipient.status !== 'ACTIVE') throw new NotFoundException('An active recipient account was not found.');
      const blocked = await tx.userBlock.findFirst({
        where: { OR: [{ blockerId: senderId, blockedId: dto.recipientUserId }, { blockerId: dto.recipientUserId, blockedId: senderId }] },
      });
      if (blocked) throw new ForbiddenException('Gifting is not available between blocked accounts.');
      const publication = await tx.publication.findUnique({
        where: { id: dto.publicationId },
        include: {
          creator: { select: { id: true, status: true } },
          publishedVersion: { include: { originalFile: { select: { status: true } } } },
          publishedLicence: { include: { rights: { select: { rightType: true, allowed: true } } } },
        },
      });
      if (!publication) throw new NotFoundException('Publication not found.');
      const block = publicationGrantBlockReason(publication, new Date());
      if (block) throw new ForbiddenException(block);
      if (publication.priceMinor === null || publication.priceMinor <= 0n) throw new BadRequestException('Only paid publications can be gifted.');
      if (publication.currency !== 'INR') throw new BadRequestException('Gifting supports INR publications only.');
      const existing = await tx.entitlement.findUnique({ where: { userId_publicationId: { userId: dto.recipientUserId, publicationId: dto.publicationId } } });
      if (existing && !['EXPIRED', 'TRANSFERRED'].includes(existing.status)) throw new ConflictException('The recipient already has an entitlement for this publication.');
      toSafeProviderAmount(publication.priceMinor);
      const commission = commissionFor(publication.priceMinor, commissionBps);
      const authorEarnings = publication.priceMinor - commission;
      const order = await tx.commerceOrder.create({
        data: {
          id: randomUUID(), orderNumber: `FOL-G${randomUUID().replace(/-/g, '').slice(0, 19).toUpperCase()}`,
          userId: senderId, giftRecipientId: dto.recipientUserId, status: 'PROVIDER_CREATING', provider: 'RAZORPAY',
          idempotencyKey: dto.idempotencyKey, currency: 'INR', subtotalMinor: publication.priceMinor,
          coinUsedMinor: 0n, platformCommissionMinor: commission, authorEarningsMinor: authorEarnings,
          items: { create: {
            publicationId: publication.id, publicationVersionId: publication.publishedVersion!.id, licenceId: publication.publishedLicence!.id,
            authorUserId: publication.creatorId, titleSnapshot: publication.title, unitPriceMinor: publication.priceMinor,
            platformCommissionBps: commissionBps, commissionMinor: commission, authorEarningsMinor: authorEarnings, currency: 'INR',
          } },
        }, include: { items: true },
      });
      await this.writeAudit(tx, senderId, 'GIFT_ORDER_CREATED', 'CommerceOrder', order.id, { recipientUserId: dto.recipientUserId, publicationId: publication.id, amountMinor: publication.priceMinor.toString() });
      return { order, shouldCreateProviderOrder: true };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    return this.openProviderOrder(senderId, prepared);
  }

  async createCoinGift(senderId: string, dto: { connectionId: string; publicationId: string; idempotencyKey: string }) {
    return this.prisma.$transaction(async (tx) => {
      const keyed = await tx.commerceOrder.findUnique({
        where: { userId_idempotencyKey: { userId: senderId, idempotencyKey: dto.idempotencyKey } },
        include: { items: true },
      });
      if (keyed) {
        if (!keyed.orderNumber.startsWith('FOL-G')) throw new ConflictException('This idempotency key was already used for another purchase.');
        if (keyed.status === 'PAID') return { orderId: keyed.id, status: 'PAID', alreadyPaid: true, accessGranted: true };
        throw new ConflictException('This coin gift is not in a completed state.');
      }
      const connection = await tx.connection.findUnique({ where: { id: dto.connectionId } });
      if (!connection?.accepted || (connection.requesterId !== senderId && connection.addresseeId !== senderId)) {
        throw new ForbiddenException('An accepted connection is required for a coin gift.');
      }
      const recipientId = connection.requesterId === senderId ? connection.addresseeId : connection.requesterId;
      if (recipientId === senderId) throw new ForbiddenException('You cannot gift a book to yourself.');
      const blocked = await tx.userBlock.findFirst({
        where: { OR: [{ blockerId: senderId, blockedId: recipientId }, { blockerId: recipientId, blockedId: senderId }] },
      });
      if (blocked) throw new ForbiddenException('Gifting is not available between blocked accounts.');
      const recipient = await tx.user.findUnique({ where: { id: recipientId }, select: { id: true, status: true } });
      if (!recipient || recipient.status !== 'ACTIVE') throw new NotFoundException('An active recipient account was not found.');
      const publication = await tx.publication.findUnique({
        where: { id: dto.publicationId },
        include: {
          creator: { select: { id: true, status: true } },
          publishedVersion: { include: { originalFile: { select: { status: true } } } },
          publishedLicence: { include: { rights: { select: { rightType: true, allowed: true } } } },
        },
      });
      if (!publication) throw new NotFoundException('Publication not found.');
      const block = publicationGrantBlockReason(publication, new Date());
      if (block) throw new ForbiddenException(block);
      if (publication.priceMinor === null || publication.priceMinor <= 0n) throw new BadRequestException('Only paid publications can be gifted.');
      if (publication.currency !== 'INR') throw new BadRequestException('Coin gifting supports INR publications only.');
      const existing = await tx.entitlement.findUnique({ where: { userId_publicationId: { userId: recipientId, publicationId: dto.publicationId } } });
      if (existing && !['EXPIRED', 'TRANSFERRED'].includes(existing.status)) throw new ConflictException('The recipient already has an entitlement for this publication.');
      const balance = await tx.walletEntry.aggregate({ where: { userId: senderId, category: 'REWARD' }, _sum: { amountMinor: true } });
      if ((balance._sum.amountMinor ?? 0n) < publication.priceMinor) throw new BadRequestException('This gift requires more Folio Coins than your balance.');
      await postEntry(tx, { userId: senderId, category: 'REWARD', amountMinor: -publication.priceMinor, reason: 'Coin gift', idempotencyKey: `gift:${senderId}:${dto.idempotencyKey}` });
      const commissionBps = getSplits().freshFolioBps;
      const commission = commissionFor(publication.priceMinor, commissionBps);
      const authorEarnings = publication.priceMinor - commission;
      const order = await tx.commerceOrder.create({
        data: {
          id: randomUUID(), orderNumber: `FOL-G${randomUUID().replace(/-/g, '').slice(0, 19).toUpperCase()}`,
          userId: senderId, giftRecipientId: recipientId, status: 'PAID', provider: 'RAZORPAY',
          idempotencyKey: dto.idempotencyKey, currency: 'INR', subtotalMinor: publication.priceMinor, coinUsedMinor: publication.priceMinor,
          platformCommissionMinor: commission, authorEarningsMinor: authorEarnings, paidAt: new Date(),
          items: { create: {
            publicationId: publication.id, publicationVersionId: publication.publishedVersion!.id, licenceId: publication.publishedLicence!.id,
            authorUserId: publication.creatorId, titleSnapshot: publication.title, unitPriceMinor: publication.priceMinor,
            platformCommissionBps: commissionBps, commissionMinor: commission, authorEarningsMinor: authorEarnings, currency: 'INR',
          } },
        }, include: { items: true },
      });
      const entitlement = existing && ['EXPIRED', 'TRANSFERRED'].includes(existing.status)
        ? await tx.entitlement.update({ where: { id: existing.id }, data: { userId: recipientId, publicationId: publication.id, status: 'ACTIVE', sourceType: 'PURCHASE', sourceOrderId: order.id, grantedAt: new Date(), expiresAt: null, revokedAt: null, revocationReason: null, suspendedAt: null, suspensionReason: null } })
        : await tx.entitlement.create({ data: { userId: recipientId, publicationId: publication.id, status: 'ACTIVE', sourceType: 'PURCHASE', sourceOrderId: order.id, grantedAt: new Date() } });
      await tx.entitlementHistory.create({ data: { entitlementId: entitlement.id, action: 'GIFT_GRANTED', actorUserId: senderId, reason: 'Coin gift granted after the sender balance was debited.', metadata: { orderId: order.id, publicationId: publication.id } } });
      const orderItem = order.items[0];
      if (!orderItem) throw new ConflictException('The coin gift order did not create a publication item.');
      await tx.royalty.create({ data: { orderItemId: orderItem.id, authorUserId: publication.creatorId, grossMinor: publication.priceMinor, platformCommissionMinor: commission, netMinor: authorEarnings, currency: 'INR', status: 'ACCRUED' } });
      await tx.notification.create({ data: { userId: recipientId, type: 'PURCHASE_CONFIRMED', title: 'A gift arrived', message: `“${publication.title}” was gifted to you.`, href: '/me/library', metadata: { orderId: order.id }, emailStatus: 'PENDING', emailNextAttemptAt: new Date() } });
      await this.writeAudit(tx, senderId, 'COIN_GIFT_GRANTED', 'CommerceOrder', order.id, { recipientUserId: recipientId, publicationId: publication.id, amountMinor: publication.priceMinor.toString() });
      return { orderId: order.id, status: 'PAID', alreadyPaid: false, accessGranted: true };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  /** Undoes a gift: coins go back to the sender, the recipient loses access, the royalty is cancelled. */
  async reverseGift(actorUserId: string, orderId: string, reason: string) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`SELECT id FROM "CommerceOrder" WHERE id = ${orderId}::uuid FOR UPDATE`);
      await tx.$queryRaw(Prisma.sql`SELECT r.id FROM "Royalty" r JOIN "OrderItem" i ON i.id = r."orderItemId" WHERE i."orderId" = ${orderId}::uuid FOR UPDATE OF r`);
      const gift = await tx.commerceOrder.findUnique({ where: { id: orderId }, select: { userId: true, items: { select: { authorUserId: true } }, entitlements: { select: { userId: true } } } });
      assertNotOwnAccount(actorUserId, gift?.userId, ...(gift?.items.map((i) => i.authorUserId) ?? []), ...(gift?.entitlements.map((e) => e.userId) ?? []));
      const result = await reverseGiftOrder(tx, orderId, reason.trim(), actorUserId);
      if (result.changed) await this.writeAudit(tx, actorUserId, 'GIFT_REVERSED', 'CommerceOrder', orderId, { reason: reason.trim() });
      return result;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async createResaleCheckout(buyerId: string, listingId: string, idempotencyKey: string, coinMinor?: string) {
    if (!this.razorpay.isConfigured()) throw new ServiceUnavailableException('Payment processing is not configured.');
    const config = resaleConfig(process.env);
    if (!config) throw new ServiceUnavailableException('Resale is not enabled.');

    const prepared = await this.prisma.$transaction(async (tx) => {
      const db = tx as any;
      const now = new Date();
      await tx.$queryRaw(Prisma.sql`
  WITH lock_result AS MATERIALIZED (
    SELECT pg_advisory_xact_lock(hashtextextended(${`resale:${listingId}`}, 0))
  )
  SELECT 1 AS locked FROM lock_result
`);
      const idem = await db.commerceOrder.findUnique({ where: { userId_idempotencyKey: { userId: buyerId, idempotencyKey } } });
      if (idem) {
        const linked = await db.transferRequest.findFirst({ where: { orderId: idem.id, listingId } });
        if (!idem.isResale || !linked) throw new ConflictException('This idempotency key was already used for another purchase.');
        return { order: idem, shouldCreateProviderOrder: false };
      }
      const listing = await db.transferListing.findUnique({ where: { id: listingId } });
      if (!listing || listing.expiresAt <= now) throw new NotFoundException('Transfer listing is unavailable.');
      if (listing.sellerUserId === buyerId) throw new ForbiddenException('You cannot acquire your own listing.');
      const own = await db.transferRequest.findUnique({ where: { listingId_buyerUserId: { listingId, buyerUserId: buyerId } } });
      if (own?.status === 'AWAITING_PAYMENT' && own.orderId && listing.status === 'AWAITING_PAYMENT' && listing.reservedUntil > now) {
        return { order: await db.commerceOrder.findUnique({ where: { id: own.orderId } }), shouldCreateProviderOrder: false };
      }
      const publication = await db.publication.findUnique({
        where: { id: listing.publicationId },
        include: {
          creator: { select: { id: true, status: true } },
          publishedVersion: { include: { originalFile: { select: { status: true } } } },
          publishedLicence: { include: { rights: { select: { rightType: true, allowed: true } } } },
        },
      });
      if (!publication) throw new NotFoundException('Publication not found.');
      const block = publicationGrantBlockReason(publication, now);
      if (block) throw new ForbiddenException(block);
      if (!publication.publishedLicence.rights.some((r: { rightType: string; allowed: boolean }) => r.rightType === 'RESALE' && r.allowed)) throw new ForbiddenException('The current licence does not permit resale.');
      if (publication.creatorId === buyerId) throw new ForbiddenException('Authors cannot buy resale copies of their own publication.');
      if (listing.currency !== 'INR') throw new BadRequestException('Resale supports INR only.');
      const seller = await db.entitlement.findUnique({ where: { id: listing.entitlementId } });
      if (!seller || seller.status !== 'ACTIVE' || seller.userId !== listing.sellerUserId) throw new ConflictException('Seller entitlement is no longer transferable.');
      const mine = await db.entitlement.findUnique({ where: { userId_publicationId: { userId: buyerId, publicationId: publication.id } } });
      if (mine && !['EXPIRED', 'TRANSFERRED'].includes(mine.status)) throw new ConflictException('This account already has an entitlement for this publication.');

      // Compare-and-set: only one buyer can hold the reservation.
      const reserved = await db.transferListing.updateMany({
        where: { id: listingId, OR: [{ status: 'LISTED' }, { status: 'AWAITING_PAYMENT', reservedUntil: { lt: now } }] },
        data: { status: 'AWAITING_PAYMENT', reservedUntil: new Date(now.getTime() + RESALE_RESERVATION_MS) },
      });
      if (reserved.count !== 1) throw new ConflictException('Another buyer is currently checking out this listing.');
      await db.transferRequest.updateMany({ where: { listingId, status: 'AWAITING_PAYMENT' }, data: { status: 'EXPIRED' } });

      const price: bigint = listing.askingPriceMinor;
      const shares = getSplits();
      await royaltyFor(db, publication.id, price, config).catch((e: Error) => { throw new ConflictException(e.message); });
      const split = splitResale(price, { ...config, authorRoyaltyBps: shares.resaleAuthorBps, sellerShareBps: shares.resaleSellerBps, buyerRewardBps: shares.resaleBuyerBps });
      const wallet = await db.walletEntry.aggregate({ where: { userId: buyerId, category: 'REWARD' }, _sum: { amountMinor: true } });
      const balanceMinor = wallet._sum.amountMinor ?? 0n;
      const requestedCoinMinor = coinMinor ? BigInt(coinMinor) : 0n;
      if (requestedCoinMinor < 0n) throw new BadRequestException('Coin amount must not be negative.');
      const coinUsedMinor = redeemableMinor(price, balanceMinor, requestedCoinMinor);
      const order = await db.commerceOrder.create({ data: {
        id: randomUUID(), orderNumber: `FOL-R${randomUUID().replace(/-/g, '').slice(0, 19).toUpperCase()}`, userId: buyerId, isResale: true,
        status: 'PROVIDER_CREATING', provider: 'RAZORPAY', idempotencyKey, currency: 'INR', subtotalMinor: price,
        coinUsedMinor, platformCommissionMinor: split.platformFeeMinor, authorEarningsMinor: split.authorRoyaltyMinor, sellerProceedsMinor: split.sellerProceedsMinor,
        buyerRewardMinor: split.buyerRewardMinor ?? 0n,
        items: { create: {
          publicationId: publication.id, publicationVersionId: publication.publishedVersionId, licenceId: publication.publishedLicenceId,
          authorUserId: publication.creatorId, titleSnapshot: publication.title, unitPriceMinor: price, platformCommissionBps: config.platformFeeBps,
          commissionMinor: split.platformFeeMinor, authorEarningsMinor: split.authorRoyaltyMinor, sellerProceedsMinor: split.sellerProceedsMinor, buyerRewardMinor: split.buyerRewardMinor ?? 0n, currency: 'INR',
        } },
      } });
      await reserveCoins(tx, buyerId, order.id, coinUsedMinor);
      const data = { orderId: order.id, amountMinor: price, currency: 'INR', status: 'AWAITING_PAYMENT' };
      const request = await db.transferRequest.upsert({
        where: { listingId_buyerUserId: { listingId, buyerUserId: buyerId } },
        create: { listingId, buyerUserId: buyerId, sellerUserId: listing.sellerUserId, entitlementId: listing.entitlementId, publicationId: listing.publicationId, ...data },
        update: data,
      });
      const policy = await latestPolicy(db, publication.id);
      await db.transferAudit.create({ data: { transferId: request.id, actorUserId: buyerId, action: 'POLICY_APPLIED', metadata: { orderId: order.id, policyVersion: policy?.version ?? null, authorRoyaltyBps: shares.resaleAuthorBps } } });
      await db.transferAudit.create({ data: { transferId: request.id, actorUserId: buyerId, action: 'BUYER_CHECKOUT_STARTED' } });
      await this.writeAudit(tx, buyerId, 'RESALE_ORDER_CREATED', 'CommerceOrder', order.id, { listingId, amountMinor: price.toString() });
      return { order, shouldCreateProviderOrder: true };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    return this.openProviderOrder(buyerId, prepared);
  }

  async markSellerProceedsPaid(actorUserId: string, settlementId: string, externalReference: string) {
    return this.prisma.$transaction(async (tx) => {
      const db = tx as any;
      const settlement = await db.transferSettlement.findUnique({ where: { id: settlementId } });
      if (!settlement) throw new NotFoundException('Settlement not found.');
      assertNotOwnAccount(actorUserId, settlement.sellerUserId);
      const unresolved = await tx.refund.count({ where: { orderId: settlement.orderId, status: { in: ['SUBMISSION_UNKNOWN', 'PENDING', 'PROCESSED'] } } });
      if (unresolved) throw new ConflictException('This sale has a refund. Reconcile it before paying the seller.');
      const changed = await db.transferSettlement.updateMany({ where: { id: settlementId, status: 'HELD' }, data: { status: 'PAID', externalReference: externalReference.trim(), paidAt: new Date() } });
      if (changed.count !== 1) throw new ConflictException('Only held seller proceeds can be marked paid.');
      await this.writeAudit(tx, actorUserId, 'SELLER_PROCEEDS_PAID', 'TransferSettlement', settlementId, { externalReference: externalReference.trim() });
      return { id: settlementId, status: 'PAID' };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  private async openProviderOrder(userId: string, prepared: { order: any; shouldCreateProviderOrder: boolean }) {
    const order = prepared.order;
    if (order.status === 'PAID') return { orderId: order.id, orderNumber: order.orderNumber, status: order.status, alreadyPaid: true };
    if (order.providerOrderId && order.status === 'AWAITING_PAYMENT') {
      const payableMinor = this.payableMinor(order);
      return { orderId: order.id, orderNumber: order.orderNumber, status: order.status, provider: 'razorpay', keyId: this.razorpay.getPublicKeyId(), providerOrderId: order.providerOrderId, amountMinor: payableMinor.toString(), currency: order.currency };
    }
    if (!prepared.shouldCreateProviderOrder) throw new ConflictException('This checkout already exists or its provider state is uncertain. FOLIO will not create a second provider order automatically; contact support for reconciliation.');

    try {
      const payableMinor = this.payableMinor(order);
      const providerOrder = await this.razorpay.createOrder({ amountMinor: payableMinor, currency: 'INR', receipt: order.orderNumber, orderId: order.id });
      if (providerOrder.amount !== toSafeProviderAmount(payableMinor) || providerOrder.currency !== 'INR' || providerOrder.status !== 'created') {
        throw new ServiceUnavailableException('The payment provider returned an order that did not match FOLIO.');
      }
      await this.prisma.$transaction(async (tx) => {
        await tx.commerceOrder.update({ where: { id: order.id }, data: { providerOrderId: providerOrder.id, status: 'AWAITING_PAYMENT', failureReason: null } });
        await tx.paymentAttempt.create({
          data: { orderId: order.id, provider: 'RAZORPAY', providerOrderId: providerOrder.id, amountMinor: payableMinor, currency: 'INR', status: 'CREATED' },
        });
        await this.writeAudit(tx, userId, 'PROVIDER_ORDER_CREATED', 'CommerceOrder', order.id, { provider: 'RAZORPAY', providerOrderId: providerOrder.id, amountMinor: order.subtotalMinor.toString(), currency: 'INR' });
      });
      return { orderId: order.id, orderNumber: order.orderNumber, status: 'AWAITING_PAYMENT', provider: 'razorpay', keyId: this.razorpay.getPublicKeyId(), providerOrderId: providerOrder.id, amountMinor: payableMinor.toString(), currency: 'INR' };
    } catch (error) {
      await this.prisma.$transaction(async (tx) => {
        await tx.commerceOrder.update({ where: { id: order.id }, data: { status: 'PROVIDER_ERROR', failureReason: 'The provider order could not be confirmed. Retry with the same idempotency key.' } });
        await releaseCoins(tx, order.id);
      }).catch(() => undefined);
      if (error instanceof BadRequestException || error instanceof ForbiddenException || error instanceof ConflictException) throw error;
      throw new ServiceUnavailableException('Checkout could not be prepared. Retry with the same idempotency key; do not create a second order.');
    }
  }

  async verifyCheckout(userId: string, orderId: string, input: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) {
    const order = await this.prisma.commerceOrder.findFirst({ where: { id: orderId, userId }, include: { items: true } });
    if (!order) throw new NotFoundException('Order not found.');
    if (order.status === 'PAID') return { orderId, status: 'PAID', message: 'Payment has already been confirmed.' };
    if (!order.providerOrderId || input.razorpay_order_id !== order.providerOrderId) throw new ForbiddenException('Payment order reference does not match FOLIO.');
    if (!this.razorpay.verifyCheckoutSignature(input.razorpay_order_id, input.razorpay_payment_id, input.razorpay_signature)) {
      throw new ForbiddenException('Payment signature verification failed. No reading access was granted.');
    }
    const payment = await this.razorpay.fetchPayment(input.razorpay_payment_id);
    this.assertPaymentMatchesOrder(payment, order);
    if (payment.status !== 'captured') throw new ConflictException('The payment is not captured yet. FOLIO will grant reading access only after capture is confirmed.');
    const result = await this.settleCapturedPayment(payment, true, false);
    return { orderId, status: result.status, accessGranted: result.accessGranted, message: result.message };
  }

  /** Recovery after an interrupted checkout: asks Razorpay what was captured. Nothing from the caller is trusted. */
  async syncOrder(userId: string, orderId: string) {
    const order = await this.prisma.commerceOrder.findFirst({ where: { id: orderId, userId } });
    if (!order) throw new NotFoundException('Order not found.');
    if (['PAID', 'PARTIALLY_REFUNDED', 'REFUND_PENDING', 'REFUNDED'].includes(order.status)) {
      const review = order.status === 'PAID' && !!order.failureReason;
      return { orderId, status: order.status, accessGranted: !review && order.status !== 'REFUNDED', review, message: review ? order.failureReason! : 'This order is already recorded.' };
    }
    const payments = order.providerOrderId ? (await this.razorpay.fetchOrderPayments(order.providerOrderId)).items : [];
    const captured = payments.find((payment) => payment.status === 'captured' && payment.order_id === order.providerOrderId);
    if (!captured) return { orderId, status: order.status, accessGranted: false, review: false, message: 'No completed payment was found for this order.' };
    const result = await this.settleCapturedPayment(captured, false, false);
    return { orderId, status: result.status, accessGranted: result.accessGranted, review: !result.accessGranted && result.status === 'PAID', message: result.message };
  }

  async handleWebhook(rawBody: Buffer | undefined, signature: string | undefined, eventId: string | undefined, body: WebhookBody) {
    if (!rawBody || !Buffer.isBuffer(rawBody) || !this.razorpay.verifyWebhookSignature(rawBody, signature)) throw new ForbiddenException('Payment webhook signature verification failed.');
    if (!eventId || eventId.length > 150) throw new BadRequestException('A valid provider event ID is required.');
    const eventType = body?.event;
    if (!eventType || eventType.length > 100) throw new BadRequestException('Payment webhook event type is missing or invalid.');
    const payloadSha256 = createHash('sha256').update(rawBody).digest('hex');
    const safePayload = this.sanitiseWebhookPayload(eventType, body);
    try {
      await this.prisma.paymentWebhookEvent.create({
        data: { provider: 'RAZORPAY', providerEventId: eventId, eventType, payloadSha256, payload: safePayload },
        select: { id: true },
      });
      // The HTTP request only authenticates and durably queues a minimal payload. A worker performs provider lookups and settlement.
      return { received: true, queued: true };
    } catch (error) {
      if (!error || typeof error !== 'object' || !('code' in error) || error.code !== 'P2002') throw error;
      const previous = await this.prisma.paymentWebhookEvent.findUnique({ where: { provider_providerEventId: { provider: 'RAZORPAY', providerEventId: eventId } }, select: { status: true } });
      if (!previous) throw error;
      return { received: true, duplicate: true, status: previous.status };
    }
  }

  async processNextWebhookEvent(): Promise<boolean> {
    const claimed = await this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        UPDATE "PaymentWebhookEvent"
        SET "status" = 'PROCESSING', "attemptCount" = "attemptCount" + 1, "lockedAt" = CURRENT_TIMESTAMP
        WHERE "id" = (
          SELECT "id" FROM "PaymentWebhookEvent"
          WHERE (("status" = 'RECEIVED' AND "nextAttemptAt" <= CURRENT_TIMESTAMP)
            OR ("status" = 'FAILED' AND "attemptCount" < 12 AND "nextAttemptAt" <= CURRENT_TIMESTAMP)
            OR ("status" = 'PROCESSING' AND "lockedAt" < CURRENT_TIMESTAMP - INTERVAL '5 minutes'))
          ORDER BY "receivedAt" ASC
          LIMIT 1
          FOR UPDATE SKIP LOCKED
        )
        RETURNING "id"
      `);
      return rows[0] ?? null;
    });
    if (!claimed) return false;

    const event = await this.prisma.paymentWebhookEvent.findUnique({ where: { id: claimed.id }, select: { id: true, eventType: true, payload: true, attemptCount: true } });
    if (!event) return true;
    try {
      const body = (event.payload ?? {}) as unknown as WebhookBody;
      const eventType = event.eventType;
      if (eventType === 'payment.captured' || eventType === 'order.paid') {
        const entity = body.payload?.payment?.entity;
        if (!entity?.id) throw new BadRequestException('Captured payment webhook did not include a payment entity.');
        const payment = await this.razorpay.fetchPayment(entity.id);
        if (payment.status !== 'captured') throw new ConflictException('Provider payment is not captured.');
        await this.settleCapturedPayment(payment, false, true);
      } else if (eventType === 'payment.authorized') {
        const entity = body.payload?.payment?.entity;
        if (!entity?.id || !entity.order_id) throw new BadRequestException('Authorised payment webhook is missing payment references.');
        await this.recordAuthorizedPayment(entity);
      } else if (eventType === 'payment.failed') {
        const entity = body.payload?.payment?.entity;
        if (!entity?.id || !entity.order_id) throw new BadRequestException('Failed payment webhook is missing payment references.');
        await this.recordFailedPayment(entity);
      } else if (eventType === 'refund.processed' || eventType === 'refund.failed') {
        const refund = body.payload?.refund?.entity;
        if (!refund?.id || !refund.payment_id || !Number.isSafeInteger(refund.amount) || !refund.currency) throw new BadRequestException('Refund webhook did not include complete payment, amount and currency details.');
        await this.applyRefundProviderStatus({ providerRefundId: refund.id, receipt: refund.receipt, providerPaymentId: refund.payment_id, amount: refund.amount, currency: refund.currency, status: eventType === 'refund.processed' ? 'processed' : 'failed' });
      } else {
        await this.prisma.paymentWebhookEvent.update({ where: { id: event.id }, data: { status: 'IGNORED', processedAt: new Date(), lockedAt: null } });
        return true;
      }
      await this.prisma.paymentWebhookEvent.update({ where: { id: event.id }, data: { status: 'PROCESSED', processedAt: new Date(), lockedAt: null, failureReason: null } });
      return true;
    } catch {
      const backoffSeconds = Math.min(2 ** Math.min(event.attemptCount, 8), 300);
      await this.prisma.paymentWebhookEvent.update({ where: { id: event.id }, data: { status: 'FAILED', lockedAt: null, nextAttemptAt: new Date(Date.now() + backoffSeconds * 1000), failureReason: 'Webhook processing failed. Check provider state and retry through the durable inbox.' } }).catch(() => undefined);
      return true;
    }
  }

  private sanitiseWebhookPayload(eventType: string, body: WebhookBody): Prisma.InputJsonValue {
    if (eventType.startsWith('payment.') || eventType === 'order.paid') {
      const payment = body.payload?.payment?.entity;
      if (!payment?.id || !payment.order_id || !Number.isSafeInteger(payment.amount) || !payment.currency || !payment.status) throw new BadRequestException('Payment webhook payload is incomplete.');
      return { event: eventType, payload: { payment: { entity: { id: payment.id, order_id: payment.order_id, amount: payment.amount, currency: payment.currency, status: payment.status, error_code: payment.error_code ?? null, error_description: payment.error_description?.slice(0, 500) ?? null } } } };
    }
    if (eventType.startsWith('refund.')) {
      const refund = body.payload?.refund?.entity;
      if (!refund?.id || !refund.payment_id || !Number.isSafeInteger(refund.amount) || !refund.currency) throw new BadRequestException('Refund webhook payload is incomplete.');
      return { event: eventType, payload: { refund: { entity: { id: refund.id, payment_id: refund.payment_id, receipt: refund.receipt ?? null, amount: refund.amount, currency: refund.currency, status: refund.status ?? null } } } };
    }
    return { event: eventType };
  }

  async createRefund(actorUserId: string, orderId: string, dto: CreateRefundDto) {
    const amountMinor = BigInt(dto.amountMinor);
    const prepared = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`SELECT id FROM "CommerceOrder" WHERE id = ${orderId}::uuid FOR UPDATE`);
      await tx.$queryRaw(Prisma.sql`SELECT r.id FROM "Royalty" r JOIN "OrderItem" i ON i.id = r."orderItemId" WHERE i."orderId" = ${orderId}::uuid FOR UPDATE OF r`);
      const parties = await tx.commerceOrder.findUnique({ where: { id: orderId }, select: { userId: true, items: { select: { authorUserId: true } } } });
      const resaleParty = await (tx as any).transferRequest.findFirst({ where: { orderId }, select: { sellerUserId: true } });
      assertNotOwnAccount(actorUserId, parties?.userId, resaleParty?.sellerUserId, ...(parties?.items.map((item) => item.authorUserId) ?? []));
      const existingByKey = await tx.refund.findUnique({ where: { orderId_idempotencyKey: { orderId, idempotencyKey: dto.idempotencyKey } } });
      if (existingByKey) {
        if (existingByKey.amountMinor !== amountMinor || existingByKey.reason !== dto.reason.trim()) throw new ConflictException('This refund idempotency key was already used with a different amount or reason.');
        return { refund: existingByKey, paymentAttemptId: existingByKey.paymentAttemptId, shouldSubmit: existingByKey.status === 'SUBMISSION_UNKNOWN' };
      }
      const order = await tx.commerceOrder.findUnique({ where: { id: orderId }, include: { payments: { where: { status: { in: ['CAPTURED', 'PARTIALLY_REFUNDED'] } }, orderBy: { capturedAt: 'desc' }, take: 1 }, refunds: { where: { status: { in: ['SUBMISSION_UNKNOWN', 'PENDING', 'PROCESSED'] } } }, items: { include: { royalty: { include: { payoutLine: { include: { payout: { select: { status: true } } } } } } } } } });
      if (!order) throw new NotFoundException('Order not found.');
      const payment = order.payments[0];
      if (!payment?.providerPaymentId) throw new ConflictException('A captured payment is required before refunding.');
      const payoutAlreadyPrepared = order.items.some((item) => ['PAYOUT_PENDING', 'PAID'].includes(item.royalty?.status ?? '') || ['PREPARED', 'PAID'].includes(item.royalty?.payoutLine?.payout.status ?? ''));
      if (payoutAlreadyPrepared) throw new ConflictException('A payout for this sale is already prepared or paid. Cancel the prepared payout or complete finance reconciliation before refunding.');
      // A reader must not be refunded for a copy they have already resold, or are mid-sale on.
      const db = tx as any;
      const resold = await db.transferSettlement.findFirst({ where: { sellerSourceOrderId: orderId } });
      if (resold) throw new ConflictException('This copy has already been resold and cannot be refunded through this flow.');
      const funded = await tx.entitlement.findMany({ where: { sourceOrderId: orderId }, select: { id: true } });
      const entitlementIds = funded.map((e) => e.id);
      const inCheckout = await db.transferListing.findFirst({ where: { entitlementId: { in: entitlementIds }, status: 'AWAITING_PAYMENT', reservedUntil: { gt: new Date() } } });
      if (inCheckout) throw new ConflictException('A buyer is paying for this copy. Retry after the reservation ends.');
      await db.transferListing.updateMany({ where: { entitlementId: { in: entitlementIds }, status: { in: ['LISTED', 'AWAITING_PAYMENT'] } }, data: { status: 'CANCELLED', reservedUntil: null } });
      const reserved = order.refunds.reduce((sum, refund) => sum + refund.amountMinor, 0n);
      const remaining = payment.amountMinor - reserved;
      if (amountMinor <= 0n || amountMinor > remaining) throw new BadRequestException('Refund amount exceeds the captured amount remaining after previous and pending refunds.');
      const refundId = randomUUID();
      const receipt = `FREF-${refundId.replace(/-/g, '').slice(0, 24).toUpperCase()}`;
      const refund = await tx.refund.create({ data: { id: refundId, orderId, paymentAttemptId: payment.id, amountMinor, currency: order.currency, reason: dto.reason.trim(), idempotencyKey: dto.idempotencyKey, providerReceipt: receipt, requestedById: actorUserId, status: 'SUBMISSION_UNKNOWN' } });
      await tx.commerceOrder.update({ where: { id: orderId }, data: { status: 'REFUND_PENDING' } });
      await this.writeAudit(tx, actorUserId, 'REFUND_REQUESTED', 'Refund', refund.id, { orderId, amountMinor: amountMinor.toString(), currency: order.currency, reason: dto.reason.trim(), providerReceipt: receipt });
      return { refund, paymentAttemptId: payment.id, shouldSubmit: true, providerPaymentId: payment.providerPaymentId };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    if (!prepared.shouldSubmit || prepared.refund.providerRefundId) return this.serializeRefund(prepared.refund);
    const payment = prepared.paymentAttemptId ? await this.prisma.paymentAttempt.findUnique({ where: { id: prepared.paymentAttemptId }, select: { providerPaymentId: true } }) : null;
    const providerPaymentId = 'providerPaymentId' in prepared ? prepared.providerPaymentId : payment?.providerPaymentId;
    if (!providerPaymentId) throw new ConflictException('Captured provider payment reference is unavailable.');
    try {
      const response = await this.razorpay.createRefund({ paymentId: providerPaymentId, amountMinor: prepared.refund.amountMinor, currency: prepared.refund.currency, receipt: prepared.refund.providerReceipt, orderId });
      const status = response.status === 'processed' ? 'PROCESSED' : response.status === 'failed' ? 'FAILED' : 'PENDING';
      const updated = await this.prisma.refund.update({ where: { id: prepared.refund.id }, data: { providerRefundId: response.id, status } });
      if (status === 'PROCESSED') await this.finalizeProcessedRefund(updated.id);
      if (status === 'FAILED') await this.reconcileOrderAfterFailedRefund(orderId);
      return this.serializeRefund(updated);
    } catch (error) {
      // Keep SUBMISSION_UNKNOWN and the same provider receipt. Reconciliation/retry must reuse this idempotency key.
      throw new ServiceUnavailableException('Refund submission could not be confirmed. It remains reserved for reconciliation; retry with the same idempotency key.');
    }
  }

  async getMyOrders(userId: string) {
    const rows = await this.prisma.commerceOrder.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: 100, include: { items: { select: { titleSnapshot: true, unitPriceMinor: true, currency: true } }, payments: { select: { status: true, capturedAt: true } }, refunds: { select: { amountMinor: true, status: true, createdAt: true } } } });
    return rows.map((row) => ({ id: row.id, orderNumber: row.orderNumber, status: row.status, currency: row.currency, totalMinor: row.subtotalMinor.toString(), commissionMinor: row.platformCommissionMinor.toString(), paidAt: row.paidAt, createdAt: row.createdAt, items: row.items.map((item) => ({ title: item.titleSnapshot, amountMinor: item.unitPriceMinor.toString(), currency: item.currency })), payments: row.payments, refunds: row.refunds.map((refund) => ({ amountMinor: refund.amountMinor.toString(), status: refund.status, createdAt: refund.createdAt })) }));
  }

  async getAuthorEarnings(userId: string) {
    const [grouped, royalties, payouts] = await Promise.all([
      this.prisma.royalty.groupBy({ by: ['status'], where: { authorUserId: userId }, _sum: { netMinor: true } }),
      this.prisma.royalty.findMany({ where: { authorUserId: userId }, orderBy: { createdAt: 'desc' }, take: 200, include: { orderItem: { select: { titleSnapshot: true } } } }),
      this.prisma.payout.findMany({ where: { authorUserId: userId }, orderBy: { createdAt: 'desc' }, take: 50, select: { payoutNumber: true, amountMinor: true, currency: true, status: true, externalReference: true, paidAt: true, createdAt: true } }),
    ]);
    return {
      totals: Object.fromEntries(grouped.map((row) => [row.status, (row._sum.netMinor ?? 0n).toString()])),
      royalties: royalties.map((item) => ({ id: item.id, title: item.orderItem.titleSnapshot, grossMinor: item.grossMinor.toString(), commissionMinor: item.platformCommissionMinor.toString(), refundedMinor: item.refundedMinor.toString(), netMinor: item.netMinor.toString(), currency: item.currency, status: item.status, createdAt: item.createdAt, reviewReason: item.reviewReason })),
      payouts: payouts.map((item) => ({ ...item, amountMinor: item.amountMinor.toString() })),
      note: 'Accrued earnings are not available for withdrawal until an authorised finance reviewer marks them payable and a payout is prepared.',
    };
  }

  async getFinanceReconciliation() {
    const sellerProceeds = await (this.prisma as any).transferSettlement.findMany({ where: { status: { in: ['HELD', 'REVIEW'] } }, orderBy: { createdAt: 'asc' }, take: 100 });
    const [orders, webhooks, refunds, payouts] = await Promise.all([
      this.prisma.commerceOrder.findMany({
        where: { OR: [{ status: { in: ['PROVIDER_CREATING', 'PROVIDER_ERROR', 'REFUND_PENDING'] } }, { failureReason: { not: null } }] },
        orderBy: { updatedAt: 'asc' }, take: 100,
        select: { id: true, orderNumber: true, status: true, currency: true, subtotalMinor: true, failureReason: true, providerOrderId: true, createdAt: true, updatedAt: true },
      }),
      this.prisma.paymentWebhookEvent.findMany({ where: { status: { in: ['RECEIVED', 'PROCESSING', 'FAILED'] } }, orderBy: { receivedAt: 'asc' }, take: 100, select: { id: true, providerEventId: true, eventType: true, status: true, attemptCount: true, nextAttemptAt: true, lockedAt: true, failureReason: true, receivedAt: true } }),
      this.prisma.refund.findMany({ where: { OR: [{ status: { in: ['SUBMISSION_UNKNOWN', 'PENDING'] } }, { status: 'PROCESSED', settledAt: null }] }, orderBy: { createdAt: 'asc' }, take: 100, select: { id: true, orderId: true, providerReceipt: true, amountMinor: true, currency: true, status: true, settledAt: true, createdAt: true } }),
      this.prisma.payout.findMany({ where: { status: 'PREPARED' }, orderBy: { createdAt: 'asc' }, take: 100, select: { id: true, payoutNumber: true, authorUserId: true, amountMinor: true, currency: true, createdAt: true } }),
    ]);
    return {
      orders: orders.map((row) => ({ ...row, subtotalMinor: row.subtotalMinor.toString() })),
      webhooks,
      refunds: refunds.map((row) => ({ ...row, amountMinor: row.amountMinor.toString() })),
      sellerProceeds: sellerProceeds.map((row: any) => ({ id: row.id, orderId: row.orderId, sellerUserId: row.sellerUserId, sellerProceedsMinor: row.sellerProceedsMinor.toString(), currency: row.currency, status: row.status, createdAt: row.createdAt })),
      preparedPayouts: payouts.map((row) => ({ ...row, amountMinor: row.amountMinor.toString() })),
      note: 'Provider-order states with uncertain outcomes require manual provider-dashboard/API reconciliation before any retry. Prepared payouts represent external transfers that have not yet been marked paid.',
    };
  }

  async retryWebhookEvent(actorUserId: string, eventId: string, reason: string) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`SELECT id FROM "PaymentWebhookEvent" WHERE id = ${eventId}::uuid FOR UPDATE`);
      const event = await tx.paymentWebhookEvent.findUnique({
        where: { id: eventId },
        select: { id: true, status: true, eventType: true, providerEventId: true, attemptCount: true },
      });
      if (!event) throw new NotFoundException('Webhook event not found.');
      if (event.status !== 'FAILED') throw new ConflictException('Only failed webhook events can be manually retried.');
      const updated = await tx.paymentWebhookEvent.update({
        where: { id: eventId },
        data: { status: 'RECEIVED', attemptCount: 0, nextAttemptAt: new Date(), lockedAt: null, processedAt: null, failureReason: null },
        select: { id: true, status: true, eventType: true },
      });
      await this.writeAudit(tx, actorUserId, 'PAYMENT_WEBHOOK_MANUAL_RETRY', 'PaymentWebhookEvent', eventId, {
        providerEventId: event.providerEventId,
        eventType: event.eventType,
        previousAttemptCount: event.attemptCount,
        reason: reason.trim(),
      });
      return updated;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async reconcileProcessedRefund(refundId: string) {
    const refund = await this.prisma.refund.findUnique({ where: { id: refundId }, select: { status: true, settledAt: true } });
    if (!refund) throw new NotFoundException('Refund not found.');
    if (refund.status !== 'PROCESSED') throw new ConflictException('Only provider-confirmed processed refunds can be reconciled automatically. Confirm unknown/pending provider states in Razorpay before taking action.');
    return this.finalizeProcessedRefund(refundId);
  }

  async markRoyaltyPayable(actorUserId: string, royaltyId: string, reason: string) {
    return this.prisma.$transaction(async (tx) => {
      const candidate = await tx.royalty.findUnique({
        where: { id: royaltyId },
        include: {
          orderItem: {
            include: {
              order: {
                include: {
                  refunds: {
                    where: { OR: [{ status: { in: ['SUBMISSION_UNKNOWN', 'PENDING'] } }, { status: 'PROCESSED', settledAt: null }] },
                    select: { id: true },
                  },
                },
              },
            },
          },
        },
      });
      if (!candidate) throw new NotFoundException('Royalty not found.');
      assertNotOwnAccount(actorUserId, candidate.authorUserId);
      if (candidate.orderItem.order.refunds.length) throw new ConflictException('Royalty cannot become payable while its sale has an unresolved refund.');
      const updated = await tx.royalty.updateMany({ where: { id: royaltyId, status: 'ACCRUED', netMinor: { gt: 0n } }, data: { status: 'PAYABLE', reviewedById: actorUserId, reviewedAt: new Date(), reviewReason: reason.trim() } });
      if (updated.count !== 1) throw new ConflictException('Royalty is not eligible for payable status. Refresh and review its current state.');
      const row = await tx.royalty.findUniqueOrThrow({ where: { id: royaltyId }, select: { id: true, status: true, netMinor: true, currency: true, reviewedAt: true } });
      await this.writeAudit(tx, actorUserId, 'ROYALTY_MARKED_PAYABLE', 'Royalty', royaltyId, { netMinor: row.netMinor.toString(), currency: row.currency, reason: reason.trim() });
      return { ...row, netMinor: row.netMinor.toString() };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async createPayout(actorUserId: string, dto: CreatePayoutDto) {
    const ids = [...new Set(dto.royaltyIds)];
    if (ids.length !== dto.royaltyIds.length) throw new BadRequestException('Duplicate royalty IDs are not allowed.');
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`SELECT id FROM "Royalty" WHERE id IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))}) FOR UPDATE`);
      const royalties = await tx.royalty.findMany({
        where: { id: { in: ids }, status: 'PAYABLE' },
        include: {
          orderItem: {
            include: {
              order: {
                include: {
                  refunds: {
                    where: { OR: [{ status: { in: ['SUBMISSION_UNKNOWN', 'PENDING'] } }, { status: 'PROCESSED', settledAt: null }] },
                    select: { id: true },
                  },
                },
              },
            },
          },
        },
      });
      if (royalties.length !== ids.length) throw new ConflictException('Every selected royalty must be PAYABLE and not already assigned to a payout.');
      const firstRoyalty = royalties[0];
      if (!firstRoyalty) throw new ConflictException('No payable royalties selected.');
      const authorId = firstRoyalty.authorUserId;
      assertNotOwnAccount(actorUserId, ...royalties.map((item) => item.authorUserId));
      const currency = firstRoyalty.currency;
      if (royalties.some((item) => item.authorUserId !== authorId || item.currency !== currency || item.netMinor <= 0n)) throw new BadRequestException('A payout must contain positive payable royalties for one author and one currency.');
      if (royalties.some((item) => item.orderItem.order.refunds.length > 0)) throw new ConflictException('A sale with an unresolved refund cannot be included in a payout.');
      const amountMinor = royalties.reduce((sum, item) => sum + item.netMinor, 0n);
      const payout = await tx.payout.create({ data: {
        payoutNumber: `PAY-${randomUUID().replace(/-/g, '').slice(0, 20).toUpperCase()}`,
        authorUserId: authorId, createdById: actorUserId, amountMinor, currency, status: 'PREPARED', notes: dto.notes?.trim() || null,
        lines: { create: royalties.map((item) => ({ royaltyId: item.id, amountMinor: item.netMinor })) },
      } });
      const updated = await tx.royalty.updateMany({ where: { id: { in: ids }, status: 'PAYABLE' }, data: { status: 'PAYOUT_PENDING' } });
      if (updated.count !== ids.length) throw new ConflictException('Royalty availability changed while the payout was being prepared.');
      await this.writeAudit(tx, actorUserId, 'PAYOUT_PREPARED', 'Payout', payout.id, { payoutNumber: payout.payoutNumber, amountMinor: amountMinor.toString(), currency, royaltyIds: ids });
      return { id: payout.id, payoutNumber: payout.payoutNumber, authorUserId: authorId, amountMinor: payout.amountMinor.toString(), currency, status: payout.status, lineCount: royalties.length };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async markPayoutPaid(actorUserId: string, payoutId: string, dto: MarkPayoutPaidDto) {
    return this.prisma.$transaction(async (tx) => {
      const payout = await tx.payout.findUnique({ where: { id: payoutId }, include: { lines: true } });
      if (!payout) throw new NotFoundException('Payout not found.');
      assertNotOwnAccount(actorUserId, payout.authorUserId);
      if (payout.status !== 'PREPARED') throw new ConflictException('Only prepared payouts can be marked paid.');
      await tx.payout.update({ where: { id: payoutId }, data: { status: 'PAID', externalReference: dto.externalReference.trim(), paidAt: new Date() } });
      const updated = await tx.royalty.updateMany({ where: { id: { in: payout.lines.map((line) => line.royaltyId) }, status: 'PAYOUT_PENDING' }, data: { status: 'PAID' } });
      if (updated.count !== payout.lines.length) throw new ConflictException('Payout royalty state changed. Reconcile before marking paid.');
      await this.writeAudit(tx, actorUserId, 'PAYOUT_MARKED_PAID', 'Payout', payout.id, { payoutNumber: payout.payoutNumber, amountMinor: payout.amountMinor.toString(), currency: payout.currency, externalReference: dto.externalReference.trim() });
      return { id: payout.id, payoutNumber: payout.payoutNumber, amountMinor: payout.amountMinor.toString(), currency: payout.currency, status: 'PAID', externalReference: dto.externalReference.trim() };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async cancelPayout(actorUserId: string, payoutId: string, reason: string) {
    return this.prisma.$transaction(async (tx) => {
      const payout = await tx.payout.findUnique({ where: { id: payoutId }, include: { lines: true } });
      if (!payout) throw new NotFoundException('Payout not found.');
      assertNotOwnAccount(actorUserId, payout.authorUserId);
      if (payout.status !== 'PREPARED') throw new ConflictException('Only prepared payouts can be cancelled.');
      await tx.payout.update({ where: { id: payoutId }, data: { status: 'CANCELLED', notes: `${payout.notes ? `${payout.notes}\n` : ''}Cancelled: ${reason.trim()}`.slice(0, 1000) } });
      await tx.royalty.updateMany({ where: { id: { in: payout.lines.map((line) => line.royaltyId) }, status: 'PAYOUT_PENDING' }, data: { status: 'PAYABLE' } });
      await this.writeAudit(tx, actorUserId, 'PAYOUT_CANCELLED', 'Payout', payout.id, { payoutNumber: payout.payoutNumber, reason: reason.trim() });
      return { id: payout.id, payoutNumber: payout.payoutNumber, status: 'CANCELLED' };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  /** Returns coins held by orders left unpaid for a day. Safe to run repeatedly. */
  async releaseStaleCoins(now = new Date()) {
    const unpaid = ['PROVIDER_CREATING', 'PROVIDER_ERROR', 'AWAITING_PAYMENT'] as const;
    const stale = await this.prisma.commerceOrder.findMany({
      where: { status: { in: [...unpaid] }, coinUsedMinor: { gt: 0n }, createdAt: { lt: new Date(now.getTime() - 24 * 60 * 60 * 1000) } },
      select: { id: true },
    });
    for (const { id } of stale) {
      await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw(Prisma.sql`SELECT id FROM "CommerceOrder" WHERE id = ${id}::uuid FOR UPDATE`);
        const order = await tx.commerceOrder.findUnique({ where: { id }, select: { status: true } });
        if (order && (unpaid as readonly string[]).includes(order.status)) await releaseCoins(tx, id);
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    }
  }

  private payableMinor(order: { subtotalMinor: bigint; coinUsedMinor?: bigint }): bigint {
    const subtotalMinor = typeof order.subtotalMinor === 'bigint' ? order.subtotalMinor : BigInt(String(order.subtotalMinor));
    const coinUsedMinor = typeof order.coinUsedMinor === 'bigint' ? order.coinUsedMinor : BigInt(String(order.coinUsedMinor ?? 0));
    return subtotalMinor - coinUsedMinor;
  }

  private assertPaymentMatchesOrder(payment: ProviderPayment, order: { providerOrderId: string | null; subtotalMinor: bigint; coinUsedMinor?: bigint; currency: string }) {
    const payableMinor = this.payableMinor(order);
    if (!order.providerOrderId || payment.order_id !== order.providerOrderId || !Number.isSafeInteger(payment.amount) || payment.amount <= 0 || BigInt(payment.amount) !== payableMinor || payment.currency !== order.currency) {
      throw new ForbiddenException('Provider payment amount, currency or order reference does not match the FOLIO order.');
    }
  }

  private async settleCapturedPayment(payment: ProviderPayment, checkoutSignatureVerified: boolean, webhookSignatureVerified: boolean) {
    const orderStub = await this.prisma.commerceOrder.findUnique({ where: { providerOrderId: payment.order_id }, select: { id: true, providerOrderId: true, subtotalMinor: true, coinUsedMinor: true, currency: true, giftRecipientId: true } });
    if (!orderStub) throw new NotFoundException('FOLIO order for captured payment was not found.');
    this.assertPaymentMatchesOrder(payment, orderStub);
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`SELECT id FROM "CommerceOrder" WHERE id = ${orderStub.id}::uuid FOR UPDATE`);
      const order = await tx.commerceOrder.findUnique({ where: { id: orderStub.id }, include: { items: true } });
      if (!order || !order.providerOrderId) throw new NotFoundException('FOLIO order disappeared during payment confirmation.');
      this.assertPaymentMatchesOrder(payment, order);
      const priorPayment = await tx.paymentAttempt.findUnique({ where: { providerPaymentId: payment.id } });
      if (priorPayment && priorPayment.orderId !== order.id) throw new ConflictException('Provider payment ID is already bound to another FOLIO order.');
      const existingAttempt = priorPayment ?? await tx.paymentAttempt.findFirst({ where: { orderId: order.id, providerOrderId: order.providerOrderId } });
      if (existingAttempt) {
        await tx.paymentAttempt.update({ where: { id: existingAttempt.id }, data: { providerPaymentId: payment.id, status: 'CAPTURED', checkoutSignatureVerified: existingAttempt.checkoutSignatureVerified || checkoutSignatureVerified, webhookSignatureVerified: existingAttempt.webhookSignatureVerified || webhookSignatureVerified, capturedAt: existingAttempt.capturedAt ?? new Date(), failureCode: null, failureDescription: null } });
      } else {
        await tx.paymentAttempt.create({ data: { orderId: order.id, provider: 'RAZORPAY', providerOrderId: order.providerOrderId, providerPaymentId: payment.id, amountMinor: this.payableMinor(order), currency: order.currency, status: 'CAPTURED', checkoutSignatureVerified, webhookSignatureVerified, capturedAt: new Date() } });
      }
      if (order.status === 'PAID' || order.status === 'PARTIALLY_REFUNDED' || order.status === 'REFUND_PENDING' || order.status === 'REFUNDED') {
        return { status: order.status, accessGranted: order.status !== 'REFUNDED', message: 'Payment was already recorded; no duplicate entitlement or royalty was created.' };
      }
      if (!await holdCoins(tx, order.id)) {
        const failureReason = 'Payment captured, but the coins for this order were already spent elsewhere. Admin refund review is required.';
        await tx.commerceOrder.update({ where: { id: order.id }, data: { status: 'PAID', paidAt: new Date(), failureReason } });
        await this.writeAudit(tx, null, 'PAYMENT_CAPTURED_REVIEW_REQUIRED', 'CommerceOrder', order.id, { paymentId: payment.id, failureReason });
        return { status: 'PAID', accessGranted: false, message: 'Payment was captured, but the coins for this order are no longer available. FOLIO has flagged it for refund review.' };
      }
      const item = order.items[0];
      if (!item || order.items.length !== 1) throw new ConflictException('FOLIO currently supports one publication per checkout order.');
      if (order.isResale) {
        const result = await settleResale(tx, { id: order.id, userId: order.userId, item }, payment.id);
        const failureReason = result.granted ? null : `Payment captured but resale not completed: ${result.reason} Admin refund review is required.`.slice(0, 500);
        await tx.commerceOrder.update({ where: { id: order.id }, data: { status: 'PAID', paidAt: new Date(), failureReason } });
        await this.writeAudit(tx, null, result.granted ? 'RESALE_SETTLED' : 'RESALE_PAYMENT_REVIEW_REQUIRED', 'CommerceOrder', order.id, { paymentId: payment.id, amountMinor: order.subtotalMinor.toString(), reason: result.reason });
        return { status: 'PAID', accessGranted: result.granted, message: result.granted ? 'Payment captured and ownership transferred.' : 'Payment was captured, but the resale could not complete. FOLIO has flagged it for refund review.' };
      }
      const publication = await tx.publication.findUnique({ where: { id: item.publicationId }, include: {
        creator: { select: { status: true } },
        publishedVersion: { include: { originalFile: { select: { status: true } } } },
        publishedLicence: { include: { rights: { select: { rightType: true, allowed: true } } } },
      } });
      const block = publication ? publicationGrantBlockReason(publication, new Date()) : 'Publication is no longer available.';
      const pointersMatch = publication?.publishedVersionId === item.publicationVersionId && publication?.publishedLicenceId === item.licenceId;
      // An older unpaid order can be paid after a newer one. The second payment grants nothing and earns nothing.
      const recipientUserId = order.giftRecipientId ?? order.userId;
      const held = await tx.entitlement.findUnique({ where: { userId_publicationId: { userId: recipientUserId, publicationId: item.publicationId } } });
      if (held && ['ACTIVE', 'SUSPENDED'].includes(held.status) && held.sourceOrderId && held.sourceOrderId !== order.id
        && ['PURCHASE', 'TRANSFER'].includes(held.sourceType)) {
        const failureReason = 'Payment captured for a book this account had already bought. Admin refund review is required.';
        await tx.commerceOrder.update({ where: { id: order.id }, data: { status: 'PAID', paidAt: new Date(), failureReason } });
        await this.writeAudit(tx, null, 'PAYMENT_CAPTURED_DUPLICATE', 'CommerceOrder', order.id, { paymentId: payment.id, earlierOrderId: held.sourceOrderId });
        return { status: 'PAID', accessGranted: false, message: 'You already own this book. This second payment is flagged for a refund.' };
      }
      await tx.commerceOrder.update({ where: { id: order.id }, data: { status: 'PAID', paidAt: new Date(), failureReason: block || !pointersMatch ? 'Payment captured, but publication eligibility changed before fulfilment. Admin refund review is required.' : null } });

      let accessGranted = false;
      if (!block && pointersMatch) {
        const existingEntitlement = await tx.entitlement.findUnique({ where: { userId_publicationId: { userId: recipientUserId, publicationId: item.publicationId } } });
        if (!existingEntitlement) {
          const entitlement = await tx.entitlement.create({ data: { userId: recipientUserId, publicationId: item.publicationId, status: 'ACTIVE', sourceType: 'PURCHASE', sourceOrderId: order.id, grantedAt: new Date() } });
          await tx.entitlementHistory.create({ data: { entitlementId: entitlement.id, action: order.giftRecipientId ? 'GIFT_GRANTED' : 'PURCHASE_GRANTED', actorUserId: order.userId, reason: order.giftRecipientId ? 'Gift entitlement granted after verified captured payment.' : 'Reading entitlement granted after verified captured payment.', metadata: { orderId: order.id, paymentId: payment.id } } });
          accessGranted = true;
        } else if (['EXPIRED', 'TRANSFERRED'].includes(existingEntitlement.status)) {
          const changed = await tx.entitlement.updateMany({ where: { id: existingEntitlement.id, status: existingEntitlement.status }, data: { status: 'ACTIVE', sourceType: 'PURCHASE', sourceOrderId: order.id, grantedAt: new Date(), expiresAt: null, revokedAt: null, revocationReason: null, suspendedAt: null, suspensionReason: null } });
          if (changed.count === 1) {
            await tx.entitlementHistory.create({ data: { entitlementId: existingEntitlement.id, action: 'PURCHASE_REACTIVATED', actorUserId: order.userId, reason: 'Reading entitlement restored after verified captured payment.', metadata: { orderId: order.id, paymentId: payment.id } } });
            accessGranted = true;
          }
        } else if (existingEntitlement.status === 'ACTIVE') {
          // A concurrent administrator grant may have arrived after checkout. Preserve access and record this purchase as its funding source.
          await tx.entitlement.update({ where: { id: existingEntitlement.id }, data: { sourceType: 'PURCHASE', sourceOrderId: order.id } });
          await tx.entitlementHistory.create({ data: { entitlementId: existingEntitlement.id, action: 'PURCHASE_CONFIRMED', actorUserId: order.userId, reason: 'Payment captured while an active entitlement already existed; existing access retained.', metadata: { orderId: order.id, paymentId: payment.id } } });
          accessGranted = true;
        }
      }
      if (!block && pointersMatch && !await tx.royalty.findUnique({ where: { orderItemId: item.id }, select: { id: true } })) {
        await tx.royalty.create({ data: { orderItemId: item.id, authorUserId: item.authorUserId, grossMinor: item.unitPriceMinor, platformCommissionMinor: item.commissionMinor, netMinor: item.authorEarningsMinor, currency: item.currency, status: 'ACCRUED' } });
      }
      if (accessGranted) {
        await (tx as any).notification.create({ data: { userId: recipientUserId, type: 'PURCHASE_CONFIRMED', title: order.giftRecipientId ? 'A gift arrived' : 'Your book is ready', message: order.giftRecipientId ? `“${item.titleSnapshot}” was gifted to you.` : `Your purchase of “${item.titleSnapshot}” is confirmed. It is now available in your library.`, href: '/me/library', metadata: { orderId: order.id, publicationId: item.publicationId }, emailStatus: 'PENDING', emailNextAttemptAt: new Date() } });
        await (tx as any).notification.create({ data: { userId: item.authorUserId, type: 'PURCHASE_CONFIRMED', title: 'A reader purchased your book', message: `A new purchase of “${item.titleSnapshot}” has been confirmed.`, href: '/payments/earnings', metadata: { orderId: order.id, publicationId: item.publicationId }, emailStatus: 'PENDING', emailNextAttemptAt: new Date() } });
      }
      await this.writeAudit(tx, null, accessGranted ? 'PAYMENT_CAPTURED_ACCESS_GRANTED' : 'PAYMENT_CAPTURED_REVIEW_REQUIRED', 'CommerceOrder', order.id, { orderNumber: order.orderNumber, amountMinor: order.subtotalMinor.toString(), currency: order.currency, paymentId: payment.id, accessGranted, failureReason: block || !pointersMatch ? 'Publication eligibility changed before fulfilment.' : null });
      return { status: 'PAID', accessGranted, message: block || !pointersMatch ? 'Payment was captured, but publication eligibility changed. FOLIO has flagged the order for administrator refund review.' : accessGranted ? 'Payment captured and reading access activated.' : 'Payment captured. Entitlement requires administrator review.' };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  private async recordAuthorizedPayment(payment: ProviderPayment) {
    const order = await this.prisma.commerceOrder.findUnique({ where: { providerOrderId: payment.order_id } });
    if (!order) return;
    this.assertPaymentMatchesOrder(payment, order);
    const existing = await this.prisma.paymentAttempt.findUnique({ where: { providerPaymentId: payment.id } });
    if (existing) {
      if (existing.orderId !== order.id) throw new ConflictException('Provider payment ID is already bound to another FOLIO order.');
      if (isCapturedPaymentState(existing.status)) return;
      await this.prisma.paymentAttempt.updateMany({ where: { id: existing.id, status: { in: ['CREATED', 'AUTHORIZED', 'FAILED'] } }, data: { status: 'AUTHORIZED' } });
    } else {
      try {
        await this.prisma.paymentAttempt.create({ data: { orderId: order.id, provider: 'RAZORPAY', providerOrderId: order.providerOrderId!, providerPaymentId: payment.id, amountMinor: this.payableMinor(order), currency: order.currency, status: 'AUTHORIZED' } });
      } catch (error) {
        if (!error || typeof error !== 'object' || !('code' in error) || error.code !== 'P2002') throw error;
        // A concurrent captured event may have inserted the payment first. Never overwrite it.
        const raced = await this.prisma.paymentAttempt.findUnique({ where: { providerPaymentId: payment.id } });
        if (!raced || raced.orderId !== order.id) throw error;
      }
    }
    // AUTHORISED is not CAPTURED: this deliberately creates no entitlement or royalty.
  }

  private async recordFailedPayment(payment: ProviderPayment) {
    const order = await this.prisma.commerceOrder.findUnique({ where: { providerOrderId: payment.order_id } });
    if (!order) return;
    this.assertPaymentMatchesOrder(payment, order);
    const existing = await this.prisma.paymentAttempt.findUnique({ where: { providerPaymentId: payment.id } });
    if (existing) {
      if (existing.orderId !== order.id) throw new ConflictException('Provider payment ID is already bound to another FOLIO order.');
      if (isCapturedPaymentState(existing.status)) return;
      await this.prisma.paymentAttempt.updateMany({ where: { id: existing.id, status: { in: ['CREATED', 'AUTHORIZED', 'FAILED'] } }, data: { status: 'FAILED', failureCode: payment.error_code, failureDescription: payment.error_description?.slice(0, 500) } });
    } else {
      try {
        await this.prisma.paymentAttempt.create({ data: { orderId: order.id, provider: 'RAZORPAY', providerOrderId: order.providerOrderId!, providerPaymentId: payment.id, amountMinor: this.payableMinor(order), currency: order.currency, status: 'FAILED', failureCode: payment.error_code, failureDescription: payment.error_description?.slice(0, 500) } });
      } catch (error) {
        if (!error || typeof error !== 'object' || !('code' in error) || error.code !== 'P2002') throw error;
        const raced = await this.prisma.paymentAttempt.findUnique({ where: { providerPaymentId: payment.id } });
        if (!raced || raced.orderId !== order.id || isCapturedPaymentState(raced.status)) return;
        await this.prisma.paymentAttempt.updateMany({ where: { id: raced.id, status: { in: ['CREATED', 'AUTHORIZED', 'FAILED'] } }, data: { status: 'FAILED', failureCode: payment.error_code, failureDescription: payment.error_description?.slice(0, 500) } });
      }
    }
    // Coins stay held: this order can still be paid at its discounted amount. releaseStaleCoins returns them later.
    // Keep the commerce order open: Razorpay documents late-authorisation transitions after a failed-looking payment.
    // A failed attempt must not close an order that may still become authorised/captured later.
  }

  private async applyRefundProviderStatus(input: { providerRefundId: string; receipt?: string; providerPaymentId?: string; amount?: number; currency?: string; status: 'processed' | 'failed' }) {
    const refund = await this.prisma.refund.findFirst({ where: { OR: [{ providerRefundId: input.providerRefundId }, ...(input.receipt ? [{ providerReceipt: input.receipt }] : [])] }, include: { paymentAttempt: { select: { providerPaymentId: true } } } });
    if (!refund) throw new NotFoundException('Local refund record for provider refund was not found.');
    if (input.providerPaymentId && input.providerPaymentId !== refund.paymentAttempt.providerPaymentId) throw new ForbiddenException('Refund webhook payment reference does not match the local refund.');
    if (input.amount !== undefined && (!Number.isSafeInteger(input.amount) || BigInt(input.amount) !== refund.amountMinor)) throw new ForbiddenException('Refund webhook amount does not match the local refund.');
    if (input.currency && input.currency !== refund.currency) throw new ForbiddenException('Refund webhook currency does not match the local refund.');
    if (refund.status === 'PROCESSED' && input.status === 'failed') return;
    const updated = await this.prisma.refund.update({ where: { id: refund.id }, data: { providerRefundId: input.providerRefundId, status: input.status === 'processed' ? 'PROCESSED' : 'FAILED' } });
    if (input.status === 'processed') await this.finalizeProcessedRefund(updated.id);
    else await this.reconcileOrderAfterFailedRefund(refund.orderId);
  }

  private async finalizeProcessedRefund(refundId: string) {
    return this.prisma.$transaction(async (tx) => {
      const refundStub = await tx.refund.findUnique({ where: { id: refundId }, select: { orderId: true } });
      if (!refundStub) throw new NotFoundException('Refund not found.');
      await tx.$queryRaw(Prisma.sql`SELECT id FROM "CommerceOrder" WHERE id = ${refundStub.orderId}::uuid FOR UPDATE`);
      await tx.$queryRaw(Prisma.sql`SELECT r.id FROM "Royalty" r JOIN "OrderItem" i ON i.id = r."orderItemId" WHERE i."orderId" = ${refundStub.orderId}::uuid FOR UPDATE OF r`);
      await tx.$queryRaw(Prisma.sql`SELECT id FROM "Refund" WHERE id = ${refundId}::uuid FOR UPDATE`);
      const refund = await tx.refund.findUnique({ where: { id: refundId }, include: { order: { include: { items: true, payments: { where: { status: { in: ['CAPTURED', 'PARTIALLY_REFUNDED', 'REFUNDED'] } }, orderBy: { capturedAt: 'desc' }, take: 1 } } } } });
      if (!refund) throw new NotFoundException('Refund not found.');
      if (refund.settledAt) return { status: refund.status, refundedMinor: refund.amountMinor.toString(), alreadySettled: true };
      if (refund.status !== 'PROCESSED') throw new ConflictException('Only provider-confirmed processed refunds can be financially settled.');
      const captured = refund.order.payments[0];
      if (!captured) throw new ConflictException('Refund has no captured payment record.');
      await tx.refund.update({ where: { id: refundId }, data: { status: 'PROCESSED' } });
      const processed = await tx.refund.findMany({ where: { orderId: refund.orderId, status: 'PROCESSED' } });
      const refunded = processed.reduce((sum, item) => sum + item.amountMinor, 0n);
      if (refunded > captured.amountMinor) throw new ConflictException('Processed refunds exceed the captured payment amount.');
      const full = refunded === captured.amountMinor;
      await tx.commerceOrder.update({ where: { id: refund.orderId }, data: { status: full ? 'REFUNDED' : 'PARTIALLY_REFUNDED' } });
      await tx.paymentAttempt.update({ where: { id: captured.id }, data: { status: full ? 'REFUNDED' : 'PARTIALLY_REFUNDED' } });
      if (full) await releaseCoins(tx, refund.orderId);
      for (const item of refund.order.items) {
        const royalty = await tx.royalty.findUnique({ where: { orderItemId: item.id } });
        if (royalty) {
          // Scale by the cash actually captured, which is below the list price when coins were used.
          const allocatedRefund = full ? royalty.grossMinor : (royalty.grossMinor * refunded) / captured.amountMinor;
          const netMinor = proportionalNet(item.authorEarningsMinor, allocatedRefund, item.unitPriceMinor);
          await tx.royalty.update({ where: { id: royalty.id }, data: { refundedMinor: allocatedRefund, netMinor, status: full ? 'REVERSED' : royalty.status } });
        }
        if (full) {
          const entitlement = await tx.entitlement.findFirst({ where: { userId: refund.order.userId, publicationId: item.publicationId, sourceOrderId: refund.orderId } });
          if (entitlement && ['ACTIVE', 'SUSPENDED'].includes(entitlement.status)) {
            await tx.entitlement.update({ where: { id: entitlement.id }, data: { status: 'REVOKED', revokedAt: new Date(), revocationReason: 'The purchase was fully refunded.', suspendedAt: null, suspensionReason: null } });
            await tx.entitlementHistory.create({ data: { entitlementId: entitlement.id, action: 'PAYMENT_REFUNDED', actorUserId: null, reason: 'Reading access revoked after the full purchase refund was processed.', metadata: { orderId: refund.orderId, refundId } } });
          }
        }
      }
      if (refund.order.isResale) {
        const buyerShort = await reverseReward(tx, refund.orderId, 'reward', refunded, captured.amountMinor);
        const sellerShort = await reverseReward(tx, refund.orderId, 'seller', refunded, captured.amountMinor);
        if (buyerShort > 0n || sellerShort > 0n) await this.writeAudit(tx, null, 'REFUND_COIN_SHORTFALL', 'CommerceOrder', refund.orderId, { buyerShortMinor: buyerShort.toString(), sellerShortMinor: sellerShort.toString() });
        // Proceeds still held off-wallet (older sales) are reversed, or flagged for a person if the refund is partial.
        await (tx as any).transferSettlement.updateMany({ where: { orderId: refund.orderId, status: { in: ['HELD', 'REVIEW'] } }, data: { status: full ? 'REVERSED' : 'REVIEW' } });
      }
      await tx.refund.update({ where: { id: refundId }, data: { settledAt: new Date() } });
      await this.writeAudit(tx, null, full ? 'REFUND_PROCESSED_FULL' : 'REFUND_PROCESSED_PARTIAL', 'CommerceOrder', refund.orderId, { refundId, refundedMinor: refunded.toString(), capturedMinor: captured.amountMinor.toString(), currency: refund.currency });
      return { status: full ? 'REFUNDED' : 'PARTIALLY_REFUNDED', refundedMinor: refunded.toString() };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  private async reconcileOrderAfterFailedRefund(orderId: string) {
    const pending = await this.prisma.refund.count({ where: { orderId, status: { in: ['SUBMISSION_UNKNOWN', 'PENDING'] } } });
    if (pending > 0) return;
    const processed = await this.prisma.refund.count({ where: { orderId, status: 'PROCESSED' } });
    await this.prisma.commerceOrder.update({ where: { id: orderId }, data: { status: processed ? 'PARTIALLY_REFUNDED' : 'PAID' } });
  }

  private async writeAudit(
    tx: Prisma.TransactionClient,
    actorUserId: string | null,
    action: string,
    resourceType: string,
    resourceId: string,
    metadata: Prisma.InputJsonValue,
  ): Promise<void> {
    // Keep financial audit writes in the same transaction as the state change.
    await tx.$queryRaw`
  WITH lock_result AS MATERIALIZED (
    SELECT pg_advisory_xact_lock(905032851)
  )
  SELECT 1::int AS locked FROM lock_result
`;
    const previous = await tx.auditLog.findFirst({ orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select: { entryHash: true } });
    const event = { actorUserId, action, resourceType, resourceId, metadata, at: new Date().toISOString() };
    const entryHash = createHash('sha256').update(`${previous?.entryHash ?? ''}\n${JSON.stringify(event)}`).digest('hex');
    await tx.auditLog.create({ data: { actorUserId, action, resourceType, resourceId, metadata, previousHash: previous?.entryHash ?? null, entryHash } });
  }

  private serializeRefund(refund: { id: string; amountMinor: bigint; currency: string; status: string; providerRefundId: string | null; providerReceipt: string; createdAt: Date }) {
    return { id: refund.id, amountMinor: refund.amountMinor.toString(), currency: refund.currency, status: refund.status, providerRefundId: refund.providerRefundId, providerReceipt: refund.providerReceipt, createdAt: refund.createdAt };
  }
}
