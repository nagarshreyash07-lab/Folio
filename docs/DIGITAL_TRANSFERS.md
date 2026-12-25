# Digital resale (exchange)

Status: implemented in source, **disabled by default**, not yet run against PostgreSQL or Razorpay.

## Flow
1. Owner of a PURCHASE or TRANSFER entitlement lists it (`POST /api/v1/me/transfers/listings`). Licence must permit RESALE.
2. Buyer calls `POST /api/v1/payments/resale-checkout`. The listing is reserved for 15 minutes; one buyer only.
3. Only a provider-verified captured payment settles (webhook or signature + server fetch), in one serializable transaction: all checks, seller entitlement to TRANSFERRED, seller reader sessions revoked, buyer granted, split recorded, notifications.
4. If any check fails, nothing transfers and the order is flagged for admin refund review.

## Money
Author royalty and platform fee are configured in basis points; the seller gets the remainder. Author royalty uses the normal royalty/payout flow. Seller proceeds are recorded as HELD in `TransferSettlement`; an administrator pays outside FOLIO and records the reference (`POST /api/v1/admin/finance/seller-proceeds/:id/paid`). There is no automatic seller payout.

## Refunds
- A purchase whose copy was resold cannot be refunded through the API.
- Refunding a purchase withdraws its open listing.
- Full refund of a resale revokes the buyer and marks HELD proceeds REVERSED. The seller's access is NOT restored automatically.
- Partial refund marks proceeds REVIEW; there is no API to resolve REVIEW yet.
- Chargebacks/disputes are not handled.

## Before enabling
Legal review of e-book resale rights; confirm with Razorpay whether collecting money for resellers is permitted on your account (marketplace split settlement such as Route, with seller KYC, may be required); tax treatment (GST, TDS/TCS); PostgreSQL concurrency and sandbox webhook tests.
