// Pure policy validation and allocation. Money is integer paise (1 coin = 100 paise).
export type Policy = { enabled: boolean; fixedPriceMinor: bigint | null; minPriceMinor: bigint; maxPriceMinor: bigint; authorRoyaltyBps: number; maxResales: number | null };
export type PlatformRules = { platformFeeBps: number; buyerRewardBps: number; maxAuthorRoyaltyBps: number };

const bps = (v: number) => Number.isInteger(v) && v >= 0 && v <= 10_000;

export function policyError(p: Policy, r: PlatformRules): string | null {
  if (![p.authorRoyaltyBps, r.platformFeeBps, r.buyerRewardBps, r.maxAuthorRoyaltyBps].every(bps)) return 'Invalid rate.';
  if (p.authorRoyaltyBps > r.maxAuthorRoyaltyBps) return 'Royalty exceeds the platform limit.';
  if (p.authorRoyaltyBps + r.platformFeeBps + r.buyerRewardBps >= 10_000) return 'Nothing would be left for the seller.';
  if (p.minPriceMinor <= 0n || p.maxPriceMinor < p.minPriceMinor) return 'Invalid price range.';
  if (p.fixedPriceMinor !== null && (p.fixedPriceMinor < p.minPriceMinor || p.fixedPriceMinor > p.maxPriceMinor)) return 'Fixed price is outside the range.';
  if (p.maxResales !== null && (!Number.isInteger(p.maxResales) || p.maxResales < 1)) return 'Invalid resale limit.';
  return null;
}

export function allocate(priceMinor: bigint, resalesSoFar: number, p: Policy, r: PlatformRules) {
  const bad = policyError(p, r);
  if (bad) throw new Error(bad);
  if (!p.enabled) throw new Error('The author has disabled resale.');
  if (p.maxResales !== null && resalesSoFar >= p.maxResales) throw new Error('Resale limit reached.');
  if (priceMinor < p.minPriceMinor || priceMinor > p.maxPriceMinor || (p.fixedPriceMinor !== null && priceMinor !== p.fixedPriceMinor)) throw new Error('Price is not allowed by the policy.');
  const part = (rate: number) => (priceMinor * BigInt(rate)) / 10_000n;
  const authorMinor = part(p.authorRoyaltyBps), platformMinor = part(r.platformFeeBps), buyerRewardMinor = part(r.buyerRewardBps);
  return { authorMinor, platformMinor, buyerRewardMinor, sellerMinor: priceMinor - authorMinor - platformMinor - buyerRewardMinor };
}
