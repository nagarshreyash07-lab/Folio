import { allocate, policyError, type Policy, type PlatformRules } from './resale-policy';

export const latestPolicy = (db: any, publicationId: string) => db.resalePolicyVersion.findFirst({ where: { publicationId }, orderBy: { version: 'desc' } });

export const platformRules = (platformFeeBps: number): PlatformRules => ({ platformFeeBps, buyerRewardBps: 0, maxAuthorRoyaltyBps: Number(process.env.FOLIO_RESALE_MAX_ROYALTY_BPS ?? 0) });

/** No saved policy keeps the previous behaviour: platform default royalty, seller-chosen price. */
export async function royaltyFor(db: any, publicationId: string, price: bigint, config: { authorRoyaltyBps: number; platformFeeBps: number }) {
  const p: Policy | null = await latestPolicy(db, publicationId);
  if (!p) return config.authorRoyaltyBps;
  allocate(price, 0, p, platformRules(config.platformFeeBps));
  return p.authorRoyaltyBps;
}
export { policyError };
