import { isCapturedPaymentState, needsRefundSettlement } from './payment-state';

describe('financial event ordering policies', () => {
  it('treats captured and refunded payment states as protected from stale failure/authorisation events', () => {
    expect(isCapturedPaymentState('CAPTURED')).toBe(true);
    expect(isCapturedPaymentState('PARTIALLY_REFUNDED')).toBe(true);
    expect(isCapturedPaymentState('REFUNDED')).toBe(true);
    expect(isCapturedPaymentState('AUTHORIZED')).toBe(false);
    expect(isCapturedPaymentState('FAILED')).toBe(false);
  });

  it('identifies provider-processed refunds whose local financial settlement still needs reconciliation', () => {
    expect(needsRefundSettlement('PROCESSED', null)).toBe(true);
    expect(needsRefundSettlement('PROCESSED', new Date())).toBe(false);
    expect(needsRefundSettlement('PENDING', null)).toBe(false);
  });
});
