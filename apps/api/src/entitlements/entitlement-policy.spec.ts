import { publicationGrantBlockReason, GrantablePublication } from './entitlement-policy';

const now = new Date('2026-12-24T12:00:00.000Z');
function validPublication(overrides: Partial<GrantablePublication> = {}): GrantablePublication {
  const versionId = 'version-1';
  const licenceId = 'licence-1';
  return {
    status: 'PUBLISHED',
    creator: { status: 'ACTIVE' },
    publishedVersionId: versionId,
    publishedLicenceId: licenceId,
    priceMinor: 0n,
    publishedVersion: { id: versionId, originalFile: { status: 'CLEAN' } },
    publishedLicence: {
      id: licenceId, status: 'APPROVED', territoryMode: 'WORLDWIDE', validFrom: new Date('2026-01-01T00:00:00.000Z'),
      expiresAt: new Date('2027-01-01T00:00:00.000Z'), publicationVersionId: versionId,
      rights: [{ rightType: 'ONLINE_READING', allowed: true }],
    },
    ...overrides,
  };
}

describe('publicationGrantBlockReason', () => {
  it('allows a published, clean, currently licensed reading edition', () => {
    expect(publicationGrantBlockReason(validPublication(), now)).toBeNull();
  });

  it('rejects unpublished publications', () => {
    expect(publicationGrantBlockReason(validPublication({ status: 'DRAFT' }), now)).toContain('published');
  });

  it('rejects a version or licence pointer mismatch', () => {
    expect(publicationGrantBlockReason(validPublication({ publishedLicenceId: 'other-licence' }), now)).toContain('do not match');
  });

  it('rejects manuscripts that are not malware-clean', () => {
    expect(publicationGrantBlockReason(validPublication({ publishedVersion: { id: 'version-1', originalFile: { status: 'INFECTED' } } }), now)).toContain('security scanning');
  });

  it('rejects expired licences', () => {
    const publication = validPublication();
    publication.publishedLicence!.expiresAt = new Date('2026-12-01T00:00:00.000Z');
    expect(publicationGrantBlockReason(publication, now)).toContain('current worldwide');
  });

  it('rejects licences that do not explicitly permit online reading', () => {
    const publication = validPublication();
    publication.publishedLicence!.rights = [{ rightType: 'ONLINE_READING', allowed: false }];
    expect(publicationGrantBlockReason(publication, now)).toContain('does not permit online reading');
  });

  it('requires commercial distribution permission for paid publications', () => {
    const publication = validPublication({ priceMinor: 499n });
    expect(publicationGrantBlockReason(publication, now)).toContain('commercial distribution');
    publication.publishedLicence!.rights.push({ rightType: 'COMMERCIAL_DISTRIBUTION', allowed: true });
    expect(publicationGrantBlockReason(publication, now)).toBeNull();
  });

  it('rejects a future-dated licence', () => {
    const publication = validPublication();
    publication.publishedLicence!.validFrom = new Date('2027-01-01T00:00:00.000Z');
    expect(publicationGrantBlockReason(publication, now)).toContain('current worldwide');
  });

  it('rejects country-limited licences until territory resolution is available', () => {
    const publication = validPublication();
    publication.publishedLicence!.territoryMode = 'SPECIFIC_COUNTRIES';
    expect(publicationGrantBlockReason(publication, now)).toContain('current worldwide');
  });
});
