import { createHash } from 'node:crypto';
import type { Prisma } from '@prisma/client';

/** Appends to the hash-chained audit log. Call inside the transaction that makes the change. */
export async function writeAudit(tx: Prisma.TransactionClient, actorUserId: string | null, action: string, resourceType: string, resourceId: string, metadata: Prisma.InputJsonObject = {}) {
  await tx.$queryRaw`WITH lock_result AS MATERIALIZED (SELECT pg_advisory_xact_lock(905032851)) SELECT 1::int AS locked FROM lock_result`;
  const previous = await tx.auditLog.findFirst({ orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select: { entryHash: true } });
  const event = { actorUserId, action, resourceType, resourceId, metadata, at: new Date().toISOString() };
  const entryHash = createHash('sha256').update(`${previous?.entryHash ?? ''}\n${JSON.stringify(event)}`).digest('hex');
  await tx.auditLog.create({ data: { actorUserId, action, resourceType, resourceId, metadata, previousHash: previous?.entryHash ?? null, entryHash } });
}
