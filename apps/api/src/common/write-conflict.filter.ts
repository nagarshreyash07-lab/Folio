import { ArgumentsHost, Catch, ConflictException } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';

/** Prisma P2034, or a raw query that hit a PostgreSQL serialization failure or deadlock. Nothing was committed. */
export function isWriteConflict(error: unknown): boolean {
  const e = error as { code?: string; meta?: { code?: string } } | null;
  return e?.code === 'P2034' || (e?.code === 'P2010' && ['40001', '40P01'].includes(e.meta?.code ?? ''));
}

/** Two requests changed the same money at once. Answer 409 (retry) instead of 500. */
@Catch()
export class WriteConflictFilter extends BaseExceptionFilter {
  override catch(exception: unknown, host: ArgumentsHost) {
    super.catch(isWriteConflict(exception) ? new ConflictException('Another change happened at the same time. Please try again.') : exception, host);
  }
}
