import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { LicenceRightType, TerritoryMode } from '@prisma/client';
import { LicenceService } from './licence.service';

describe('LicenceService policy checks', () => {
  const service = new LicenceService({} as never, {} as never, {} as never);
  const allRights = Object.values(LicenceRightType).map((rightType) => ({ rightType, allowed: rightType === LicenceRightType.ONLINE_READING }));
  const validDto = {
    licenceType: 'ORIGINAL_WORK',
    rightsHolderName: 'Author Name',
    ownershipBasis: 'AUTHOR_CREATED',
    territoryMode: TerritoryMode.WORLDWIDE,
    territories: [],
    rights: allRights,
  };
  const privateApi = service as unknown as {
    validateDeclaration: (dto: {
      licenceType: string;
      rightsHolderName: string;
      ownershipBasis: string;
      territoryMode: TerritoryMode;
      territories: string[];
      rights: typeof allRights;
      validFrom?: string;
      expiresAt?: string;
    }) => void;
    validateStoredRights: (rights: typeof allRights, priceMinor: bigint | null) => void;
    detectEvidenceMime: (buffer: Buffer, filename: string) => string;
    assertNoReviewConflict: (reviewerId: string, rightsHolderId: string, creatorId: string) => void;
  };

  it('requires explicit declaration of every supported right', () => {
    const incomplete = { ...validDto, rights: allRights.slice(1) };
    expect(() => privateApi.validateDeclaration(incomplete)).toThrow(BadRequestException);
  });

  it('requires explicit online reading permission', () => {
    const noReading = { ...validDto, rights: allRights.map((right) => ({ ...right, allowed: false })) };
    expect(() => privateApi.validateDeclaration(noReading)).toThrow('ONLINE_READING permission is required');
  });

  it('requires commercial distribution permission for paid publications', () => {
    expect(() => privateApi.validateStoredRights(allRights, BigInt(49900))).toThrow('Commercial distribution must be expressly permitted');
  });

  it('does not require commercial permission for a free publication', () => {
    expect(() => privateApi.validateStoredRights(allRights, null)).not.toThrow();
  });

  it('rejects inconsistent territorial declarations', () => {
    const invalid = { ...validDto, territoryMode: TerritoryMode.SPECIFIC_COUNTRIES, territories: [] };
    expect(() => privateApi.validateDeclaration(invalid)).toThrow('Choose at least one ISO country code');
  });

  it('accepts a matching PDF signature and rejects a renamed executable', () => {
    expect(privateApi.detectEvidenceMime(Buffer.from('%PDF-1.7'), 'proof.pdf')).toBe('application/pdf');
    expect(() => privateApi.detectEvidenceMime(Buffer.from('MZ executable'), 'proof.pdf')).toThrow(BadRequestException);
  });

  it('rejects self-review by either author or rights-holder', () => {
    expect(() => privateApi.assertNoReviewConflict('author-1', 'author-1', 'author-1')).toThrow(ForbiddenException);
    expect(() => privateApi.assertNoReviewConflict('reviewer-1', 'holder-1', 'author-1')).not.toThrow();
  });
});
