const capturedOrRefunded = new Set(['CAPTURED', 'PARTIALLY_REFUNDED', 'REFUNDED']);

/** Older/duplicate authorisation or failure webhooks must not downgrade captured payment state. */
export function isCapturedPaymentState(status: string): boolean {
  return capturedOrRefunded.has(status);
}

/** Refund settlement is a separate accounting transition from the provider's processed state. */
export function needsRefundSettlement(status: string, settledAt: Date | null): boolean {
  return status === 'PROCESSED' && settledAt === null;
}
