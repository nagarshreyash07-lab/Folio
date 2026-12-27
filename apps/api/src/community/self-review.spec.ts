import { CommunityService } from './community.service';

describe('reviews', () => {
  it('refuses an author reviewing their own book, even with a purchased copy', async () => {
    const create = jest.fn();
    const prisma = {
      entitlement: { findFirst: jest.fn().mockResolvedValue({ sourceType: 'PURCHASE', publication: { creatorId: 'a1', status: 'PUBLISHED' } }) },
      publicationReview: { create },
    };
    const service = new CommunityService(prisma as any, {} as any);
    await expect(service.submitReview('a1', 'p1', { entitlementId: 'e1', rating: 5, body: 'A long enough review of my own book.' })).rejects.toThrow('own book');
    expect(create).not.toHaveBeenCalled();
  });
});
