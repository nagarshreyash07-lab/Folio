export type GrantablePublication = {
  status: string;
  creator: { status: string };
  publishedVersionId: string | null;
  publishedLicenceId: string | null;
  priceMinor: bigint | null;
  publishedVersion: { id: string; originalFile: { status: string } } | null;
  publishedLicence: {
    id: string;
    status: string;
    territoryMode: string;
    validFrom: Date | null;
    expiresAt: Date | null;
    publicationVersionId: string | null;
    rights: Array<{ rightType: string; allowed: boolean }>;
  } | null;
};

export function publicationGrantBlockReason(publication: GrantablePublication, now = new Date()): string | null {
  if (publication.status !== 'PUBLISHED') return 'Only a published publication can receive a reading entitlement.';
  if (publication.creator.status !== 'ACTIVE') return 'The author account is not currently active.';
  if (!publication.publishedVersion || !publication.publishedLicence) return 'The publication is missing its approved reading version or licence.';
  if (publication.publishedVersionId !== publication.publishedVersion.id
    || publication.publishedLicenceId !== publication.publishedLicence.id
    || publication.publishedLicence.publicationVersionId !== publication.publishedVersion.id) {
    return 'The publication, manuscript version and licence do not match.';
  }
  if (publication.publishedVersion.originalFile.status !== 'CLEAN') return 'The manuscript has not passed security scanning.';
  const licence = publication.publishedLicence;
  if (licence.status !== 'APPROVED' || licence.territoryMode !== 'WORLDWIDE'
    || (licence.validFrom && licence.validFrom > now)
    || (licence.expiresAt && licence.expiresAt <= now)) {
    return 'The publication does not have a current worldwide approved licence.';
  }
  if (!licence.rights.some((right) => right.rightType === 'ONLINE_READING' && right.allowed)) {
    return 'The publication licence does not permit online reading.';
  }
  if (publication.priceMinor !== null && publication.priceMinor > 0n
    && !licence.rights.some((right) => right.rightType === 'COMMERCIAL_DISTRIBUTION' && right.allowed)) {
    return 'The publication licence does not permit commercial distribution.';
  }
  return null;
}
