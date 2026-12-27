/**
 * Revenue shares in basis points (100 = 1%), set only through the server environment.
 * Folio receives whatever is left. An unset value uses the default; a bad one stops checkout.
 */
export function getSplits(env: Record<string, string | undefined> = process.env) {
  const read = (name: string, fallback: number) => {
    const raw = env[name]?.trim();
    if (!raw) return fallback;
    if (!/^\d{1,5}$/.test(raw) || Number(raw) > 10_000) throw new Error(`${name} must be a whole number from 0 to 10000.`);
    return Number(raw);
  };
  const splits = {
    resaleSellerBps: read('FOLIO_SPLIT_RESALE_SELLER_BPS', 4000),
    resaleBuyerBps: read('FOLIO_SPLIT_RESALE_BUYER_BPS', 1000),
    resaleAuthorBps: read('FOLIO_SPLIT_RESALE_AUTHOR_BPS', 4000),
    freshFolioBps: read('FOLIO_SPLIT_NEW_FOLIO_BPS', 8500),
  };
  if (splits.resaleSellerBps + splits.resaleBuyerBps + splits.resaleAuthorBps > 10_000) throw new Error('The resale shares add up to more than 100%.');
  return splits;
}
