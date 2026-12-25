export function parseCommissionBps(value: string | undefined): number {
  if (!value || !/^(0|[1-9][0-9]{0,3}|10000)$/.test(value)) {
    throw new Error('FOLIO_PLATFORM_COMMISSION_BPS must be configured as an integer from 0 to 10000.');
  }
  const bps = Number(value);
  if (!Number.isSafeInteger(bps) || bps < 0 || bps > 10_000) {
    throw new Error('Platform commission basis points are invalid.');
  }
  return bps;
}

export function commissionFor(grossMinor: bigint, basisPoints: number): bigint {
  if (grossMinor <= 0n) throw new Error('Gross amount must be positive.');
  if (!Number.isInteger(basisPoints) || basisPoints < 0 || basisPoints > 10_000) throw new Error('Commission basis points are invalid.');
  return (grossMinor * BigInt(basisPoints)) / 10_000n;
}

export function toSafeProviderAmount(amountMinor: bigint): number {
  if (amountMinor <= 0n || amountMinor > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('Payment amount is outside the supported provider range.');
  return Number(amountMinor);
}

export function proportionalNet(originalNet: bigint, refunded: bigint, gross: bigint): bigint {
  if (gross <= 0n || refunded < 0n || refunded > gross || originalNet < 0n) throw new Error('Refund allocation values are invalid.');
  return (originalNet * (gross - refunded)) / gross;
}
