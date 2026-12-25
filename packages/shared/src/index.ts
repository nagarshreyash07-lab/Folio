export const FOLIO_BRAND = 'FOLIO' as const;
export const API_VERSION = 'v1' as const;

export type PublicationVisibility = 'PRIVATE' | 'PUBLIC';
export type PublicationStatus = 'DRAFT' | 'SUBMITTED' | 'UNDER_REVIEW' | 'APPROVED' | 'PUBLISHED' | 'REJECTED' | 'SUSPENDED' | 'ARCHIVED';
export type LicenceStatus = 'PENDING' | 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED' | 'EXPIRED' | 'SUSPENDED' | 'REVOKED';
export type EntitlementStatus = 'ACTIVE' | 'SUSPENDED' | 'REVOKED' | 'TRANSFERRED' | 'EXPIRED';
