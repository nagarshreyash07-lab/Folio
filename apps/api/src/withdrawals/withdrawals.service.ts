import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Prisma, WithdrawalStatus } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { writeAudit } from '../security/audit';
import { assertNotOwnAccount } from '../security/own-account';
import { MIN_WITHDRAWAL_MINOR, postEntry } from '../transfers/wallet-ledger';

const UPI = /^[A-Za-z0-9._-]{2,64}@[A-Za-z][A-Za-z0-9]{1,63}$/;
const serializable = { isolationLevel: Prisma.TransactionIsolationLevel.Serializable };

export type CoinSettingsInput = { withdrawSellerCoins: boolean; withdrawBuyerRewardCoins: boolean };

/**
 * Coin withdrawals. 1 coin = ₹1 = 100 paise. FOLIO never sends money here: an administrator
 * pays the UPI ID outside FOLIO and records the bank reference, or records that it failed.
 */
@Injectable()
export class WithdrawalsService {
  constructor(private readonly prisma: PrismaService) {}

  async settings(db: Prisma.TransactionClient = this.prisma) {
    const row = await db.coinSettings.findUnique({ where: { id: 1 } });
    return { withdrawSellerCoins: row?.withdrawSellerCoins ?? false, withdrawBuyerRewardCoins: row?.withdrawBuyerRewardCoins ?? false, minimumMinor: MIN_WITHDRAWAL_MINOR.toString() };
  }

  async saveSettings(actorUserId: string, input: CoinSettingsInput, reason: string) {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.settings(tx);
      const data = { withdrawSellerCoins: input.withdrawSellerCoins, withdrawBuyerRewardCoins: input.withdrawBuyerRewardCoins, updatedById: actorUserId };
      await tx.coinSettings.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data });
      await writeAudit(tx, actorUserId, 'COIN_SETTINGS_CHANGED', 'CoinSettings', '1', { before, after: { ...input }, reason });
      return this.settings(tx);
    }, serializable);
  }

  /** Orders that gave this user coins and now have a refund in progress. */
  private async refundPendingOrders(db: Prisma.TransactionClient, userId: string) {
    const credits = await db.walletEntry.findMany({ where: { userId, OR: [{ idempotencyKey: { startsWith: 'seller:' } }, { idempotencyKey: { startsWith: 'reward:' } }] }, select: { idempotencyKey: true } });
    const ids = credits.map((c) => c.idempotencyKey.split(':')[1]!);
    const pending = await db.commerceOrder.findMany({ where: { id: { in: ids }, status: 'REFUND_PENDING' }, select: { id: true } });
    return new Set(pending.map((o) => o.id));
  }

  /**
   * Coins are one balance. Spending is counted against coins that cannot be withdrawn first,
   * so withdrawable = the smaller of the balance and what enabled sources earned, less past withdrawals.
   */
  async available(userId: string, db: Prisma.TransactionClient = this.prisma) {
    const settings = await this.settings(db);
    const entries = await db.walletEntry.findMany({ where: { userId, category: 'REWARD' }, select: { amountMinor: true, idempotencyKey: true } });
    const sources = [...(settings.withdrawSellerCoins ? ['seller'] : []), ...(settings.withdrawBuyerRewardCoins ? ['reward'] : [])];
    const held = await this.refundPendingOrders(db, userId);
    let balance = 0n;
    let eligible = 0n;
    for (const e of entries) {
      balance += e.amountMinor;
      const [kind, ref] = e.idempotencyKey.split(':') as [string, string];
      const source = kind.replace('-reversal', '');
      if (kind === 'withdraw' || kind === 'withdraw-return' || (sources.includes(source) && !held.has(ref))) eligible += e.amountMinor;
    }
    const withdrawable = sources.length === 0 ? 0n : eligible < balance ? eligible : balance;
    return { balanceMinor: balance, withdrawableMinor: withdrawable > 0n ? withdrawable : 0n, open: sources.length > 0 };
  }

  async mine(userId: string) {
    const [a, rows] = await Promise.all([this.available(userId), this.prisma.coinWithdrawal.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: 50 })]);
    return { open: a.open, balanceMinor: a.balanceMinor.toString(), withdrawableMinor: a.withdrawableMinor.toString(), minimumMinor: MIN_WITHDRAWAL_MINOR.toString(), withdrawals: rows.map((r) => this.view(r)) };
  }

  async request(userId: string, input: { amountMinor: string; upiId: string; idempotencyKey: string }) {
    if (!/^\d{1,12}$/.test(input.amountMinor)) throw new BadRequestException('The amount must be a whole number of paise.');
    const amountMinor = BigInt(input.amountMinor);
    const upiId = input.upiId.trim();
    if (!UPI.test(upiId)) throw new BadRequestException('Enter a valid UPI ID, such as name@bank.');
    return this.prisma.$transaction(async (tx) => {
      // The same lock every wallet write takes.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${userId}))`;
      const same = await tx.coinWithdrawal.findUnique({ where: { userId_idempotencyKey: { userId, idempotencyKey: input.idempotencyKey } } });
      if (same) {
        if (same.amountMinor !== amountMinor || same.upiId !== upiId) throw new ConflictException('This request key was already used for a different withdrawal.');
        return this.view(same);
      }
      const { open, withdrawableMinor } = await this.available(userId, tx);
      if (!open) throw new ConflictException('Coin withdrawals are not open yet.');
      if (amountMinor < MIN_WITHDRAWAL_MINOR) throw new BadRequestException('The minimum withdrawal is 1,000 coins.');
      if (amountMinor > withdrawableMinor) throw new ConflictException('That is more than your withdrawable coins.');
      if (await tx.coinWithdrawal.findFirst({ where: { userId, status: { in: ['REQUESTED', 'APPROVED'] } } })) throw new ConflictException('You already have a withdrawal in progress.');
      const row = await tx.coinWithdrawal.create({ data: { id: randomUUID(), userId, amountMinor, upiId, idempotencyKey: input.idempotencyKey } });
      await postEntry(tx, { userId, category: 'REWARD', amountMinor: -amountMinor, reason: 'Coin withdrawal', idempotencyKey: `withdraw:${row.id}` });
      await writeAudit(tx, userId, 'WITHDRAWAL_REQUESTED', 'CoinWithdrawal', row.id, { amountMinor: amountMinor.toString() });
      return this.view(row);
    }, serializable);
  }

  cancel(userId: string, id: string) {
    return this.move(userId, id, { from: ['REQUESTED'], to: 'CANCELLED', ownerOnly: true, returnCoins: true });
  }
  approve(actor: string, id: string) {
    return this.move(actor, id, { from: ['REQUESTED'], to: 'APPROVED' });
  }
  reject(actor: string, id: string, reason: string) {
    return this.move(actor, id, { from: ['REQUESTED', 'APPROVED'], to: 'REJECTED', reason, returnCoins: true });
  }
  markPaid(actor: string, id: string, externalReference: string) {
    const reference = externalReference.trim();
    if (reference.length < 4) throw new BadRequestException('Enter the bank or UPI transaction reference.');
    return this.move(actor, id, { from: ['APPROVED'], to: 'PAID', reference });
  }
  /** A payment that bounced, before or after it was recorded as paid. The coins go back. */
  markFailed(actor: string, id: string, reason: string) {
    return this.move(actor, id, { from: ['APPROVED', 'PAID'], to: 'FAILED', reason, returnCoins: true });
  }

  private async move(actor: string, id: string, change: { from: WithdrawalStatus[]; to: WithdrawalStatus; reason?: string; reference?: string; returnCoins?: boolean; ownerOnly?: boolean }) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const row = await tx.coinWithdrawal.findUnique({ where: { id }, include: { user: { select: { status: true } } } });
        if (!row || (change.ownerOnly && row.userId !== actor)) throw new NotFoundException('Withdrawal not found.');
        if (!change.ownerOnly) assertNotOwnAccount(actor, row.userId);
        if ((change.to === 'APPROVED' || change.to === 'PAID') && (row.user.status !== 'ACTIVE' || (await this.refundPendingOrders(tx, row.userId)).size)) {
          throw new ConflictException('This account is not active, or a sale that gave it coins is being refunded.');
        }
        const changed = await tx.coinWithdrawal.updateMany({ where: { id, status: { in: change.from } }, data: {
          status: change.to,
          ...(change.reason ? { reason: change.reason.trim() } : {}),
          ...(change.reference ? { externalReference: change.reference, paidAt: new Date(), paidById: actor } : {}),
          ...(!change.ownerOnly ? { decidedById: actor } : {}),
        } });
        if (changed.count !== 1) throw new ConflictException(`This withdrawal is ${row.status.toLowerCase()} and cannot be changed that way.`);
        if (change.returnCoins) await postEntry(tx, { userId: row.userId, category: 'REWARD', amountMinor: row.amountMinor, reason: 'Withdrawal returned', idempotencyKey: `withdraw-return:${id}` });
        await writeAudit(tx, actor, `WITHDRAWAL_${change.to}`, 'CoinWithdrawal', id, { amountMinor: row.amountMinor.toString(), reason: change.reason ?? null, externalReference: change.reference ?? null });
        if (!change.ownerOnly) {
          await tx.notification.create({ data: { userId: row.userId, type: 'SYSTEM', title: `Withdrawal ${change.to.toLowerCase()}`, message: change.reason ? change.reason.trim().slice(0, 900) : `Your coin withdrawal is now ${change.to.toLowerCase()}.`, href: '/me/wallet', emailStatus: 'PENDING', emailNextAttemptAt: new Date() } });
        }
        return { id, status: change.to };
      }, serializable);
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') throw new ConflictException('That transaction reference is already recorded on another withdrawal.');
      throw error;
    }
  }

  /** The full UPI ID is needed to pay, so each look at this list is logged. */
  async adminList(actor: string) {
    const rows = await this.prisma.coinWithdrawal.findMany({ orderBy: { createdAt: 'desc' }, take: 200, include: { user: { select: { email: true } } } });
    await this.prisma.$transaction((tx) => writeAudit(tx, actor, 'WITHDRAWALS_VIEWED', 'CoinWithdrawal', 'list', { count: rows.length }));
    return rows.map((r) => ({ ...this.view(r), upiId: r.upiId, userId: r.userId, email: r.user.email }));
  }

  private view(r: { id: string; amountMinor: bigint; upiId: string; status: WithdrawalStatus; reason: string | null; externalReference: string | null; createdAt: Date; paidAt: Date | null }) {
    const [name, bank] = r.upiId.split('@') as [string, string];
    return { id: r.id, amountMinor: r.amountMinor.toString(), upiId: `${name.slice(0, 2)}•••@${bank}`, status: r.status, reason: r.reason, externalReference: r.externalReference, createdAt: r.createdAt, paidAt: r.paidAt };
  }
}
