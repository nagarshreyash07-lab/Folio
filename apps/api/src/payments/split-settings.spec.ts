import { getSplits } from './split-settings';

describe('getSplits', () => {
  it('uses the agreed defaults and lets the environment override them', () => {
    expect(getSplits({})).toEqual({ resaleSellerBps: 4000, resaleBuyerBps: 1000, resaleAuthorBps: 4000, freshFolioBps: 8500 });
    expect(getSplits({ FOLIO_SPLIT_NEW_FOLIO_BPS: '1500' }).freshFolioBps).toBe(1500);
  });
  it('rejects bad values', () => {
    expect(() => getSplits({ FOLIO_SPLIT_NEW_FOLIO_BPS: '15%' })).toThrow();
    expect(() => getSplits({ FOLIO_SPLIT_RESALE_SELLER_BPS: '9000' })).toThrow();
  });
});
