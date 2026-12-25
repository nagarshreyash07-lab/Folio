import { commissionFor, parseCommissionBps, proportionalNet, toSafeProviderAmount } from './payment.math';

describe('payment money helpers', () => {
  it('requires an explicitly configured commission rate', () => {
    expect(() => parseCommissionBps(undefined)).toThrow();
    expect(parseCommissionBps('2000')).toBe(2000);
    expect(parseCommissionBps('0')).toBe(0);
    expect(parseCommissionBps('10000')).toBe(10000);
  });
  it('rejects invalid commission rates', () => {
    for (const value of ['-1', '1.5', '10001', ' 2000', '']) expect(() => parseCommissionBps(value)).toThrow();
  });
  it('calculates commission in integer minor units without floats', () => {
    expect(commissionFor(10_001n, 2000)).toBe(2000n);
    expect(commissionFor(499n, 1500)).toBe(74n);
    expect(commissionFor(500n, 10_000)).toBe(500n);
  });
  it('rejects zero, negative and unsafe provider amounts', () => {
    expect(toSafeProviderAmount(10n)).toBe(10);
    expect(() => toSafeProviderAmount(0n)).toThrow();
    expect(() => toSafeProviderAmount(-1n)).toThrow();
    expect(() => toSafeProviderAmount(BigInt(Number.MAX_SAFE_INTEGER) + 1n)).toThrow();
  });
  it('allocates partial refunds proportionally using integer arithmetic', () => {
    expect(proportionalNet(8000n, 2500n, 10000n)).toBe(6000n);
    expect(proportionalNet(8000n, 10000n, 10000n)).toBe(0n);
    expect(() => proportionalNet(8000n, 10001n, 10000n)).toThrow();
  });
});
