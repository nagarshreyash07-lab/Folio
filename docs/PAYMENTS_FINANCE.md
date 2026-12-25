# Payments and finance (Phase 9 source implementation)

FOLIO currently has a Razorpay provider adapter for **INR checkout only**. It is a source implementation and is not approved for live transactions until the release checks at the end of this document pass.

## Configuration

Set these on the API server only; never expose the secret values to the web app:

- `RAZORPAY_KEY_ID` — public checkout key ID.
- `RAZORPAY_KEY_SECRET` — server-side API and checkout-signature secret.
- `RAZORPAY_WEBHOOK_SECRET` — webhook signing secret configured for the exact webhook URL.
- `FOLIO_PLATFORM_COMMISSION_BPS` — explicit platform commission from 0 to 10000 basis points. This is intentionally not hardcoded; the operator must configure and approve the commercial rate.

Use separate test and live credentials and separate webhook configurations. Keep the API server clock synchronised. Never commit `.env` files or credentials.

## Checkout flow

1. The authenticated client sends `POST /api/v1/payments/checkout` with `publicationId` and a stable idempotency key.
2. The API obtains title, price, currency, author, published version and approved licence from PostgreSQL. It does not accept a client-supplied amount.
3. FOLIO stores the order and one item using integer minor units (`BigInt`), snapshots the exact version/licence and commission split, then creates a Razorpay order server-side.
4. The provider order ID and amount are passed to Standard Checkout.
5. Checkout returns provider identifiers and a signature. FOLIO verifies the HMAC on the server, fetches the payment from Razorpay, and confirms exact order ID, amount, currency and `captured` status.
6. The webhook endpoint verifies the HMAC against the raw request bytes, requires the provider event ID, minimises the stored payload to settlement fields, and durably inserts a unique inbox row before acknowledging the provider.
7. A separate worker claims inbox records with PostgreSQL `FOR UPDATE SKIP LOCKED`, fetches payment state from Razorpay, and performs settlement. Failed jobs receive exponential retry delays for up to twelve attempts; a stale PROCESSING lock can be reclaimed after five minutes. After the automatic retry ceiling, an administrator must inspect provider state and use the audited manual-retry endpoint with a reason.
8. The settlement transaction locks the FOLIO order and grants the PURCHASE entitlement only if the publication, exact version, exact licence and current rights remain eligible. A duplicate/out-of-order notification cannot downgrade an already captured payment or issue a second entitlement/royalty.

An `authorized` payment is **not** a captured payment and creates no reading entitlement. A frontend success callback is never sufficient evidence by itself.

The integration follows Razorpay's server-side Orders API requirement and documented checkout/payment verification sequence. See [Razorpay integration steps](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps) and [Razorpay webhook guidance](https://razorpay.com/docs/webhooks).

## API routes

### Signed-in users

- `POST /api/v1/payments/checkout` — create/reuse a server-priced checkout order.
- `POST /api/v1/payments/orders/:orderId/verify` — verify checkout callback and provider payment state.
- `GET /api/v1/payments/orders` — list the current user's orders, attempts and refunds.
- `GET /api/v1/payments/earnings` — list the current author's royalty and payout records.

### Provider

- `POST /api/v1/payments/webhooks/razorpay` — HMAC-verified, durable inbox endpoint. Configure `payment.authorized`, `payment.failed`, `payment.captured`, `order.paid`, `refund.processed` and `refund.failed` as applicable in the Razorpay dashboard. Preserve raw request bytes. The handler deduplicates with `x-razorpay-event-id`, stores a payload hash and whitelisted settlement fields, then acknowledges without calling the provider API.
- `pnpm payments:worker` — run separately from the API process. It drains the durable inbox, retries transient errors with backoff, and reclaims stale PROCESSING events. Run at least one worker in every environment receiving payment webhooks; multiple workers can share the inbox safely through row locking.

### Administrator / finance role

All `/api/v1/admin/...` routes require an authenticated session and `ADMINISTRATOR` or `SUPER_ADMINISTRATOR` role.

- `GET /api/v1/admin/finance/reconciliation` — unresolved provider-order states, received/processing/failed webhook records (including attempt count, retry time and lock time), pending/unknown refunds, processed refunds awaiting local settlement, and prepared payouts.
- `POST /api/v1/admin/finance/webhooks/:eventId/retry` — manually requeue a failed webhook event after provider-state inspection; requires a reason and writes an audit record.
- `POST /api/v1/admin/finance/refunds/:refundId/reconcile` — rerun local ledger settlement for a provider-confirmed processed refund.
- `POST /api/v1/admin/payments/orders/:orderId/refunds` — request a full or partial refund with an idempotency key.
- `POST /api/v1/admin/royalties/:royaltyId/payable` — review an accrued royalty and mark it payable.
- `POST /api/v1/admin/payouts` — prepare a payout for selected payable royalties from one author and one currency.
- `POST /api/v1/admin/payouts/:payoutId/paid` — record an externally completed payout and mandatory transfer reference.
- `POST /api/v1/admin/payouts/:payoutId/cancel` — cancel a prepared payout and release its royalty entries.

## Failure and reconciliation behaviour

- Checkout uses a per-user/publication advisory lock and a unique `(userId, idempotencyKey)` constraint.
- If provider-order creation or local persistence has an uncertain outcome, FOLIO does **not** automatically create a second Razorpay order. The order appears in the finance reconciliation queue and must be checked against the provider dashboard/API before operations staff take action. This deliberately favours avoiding duplicate charges over silently retrying an ambiguous external side effect.
- Refund requests reserve the amount locally before calling the provider. `X-Refund-Idempotency` reuses the same receipt/key for a retry of the same refund request. The provider response is checked against payment ID, amount, currency and state.
- A refund's provider status and local accounting settlement are separate. A processed refund with `settledAt = null` remains visible in reconciliation and can safely be re-applied under a row lock.
- Full refunds revoke the purchase entitlement after provider confirmation. Partial refunds adjust the royalty calculation but leave reading access active in this implementation; this product policy must be reflected in customer terms and approved by legal/finance before launch.
- Refunds are blocked if a payout for that sale is prepared or paid. Payout preparation is blocked while an associated sale has an unresolved refund.
- Financial state transitions are written to the existing hash-linked audit log in the same database transaction where possible.

Razorpay documents operation-specific idempotency for refund API retries; this does not imply a universal idempotency header for all payment API operations. See [Razorpay webhook, retry and idempotency guidance](https://razorpay.com/blog/payment-gateway-webhooks-india).

## Royalty and payout accounting

- Money is stored as integer minor units. No floating-point arithmetic is used for commissions or refund proration.
- Commission is calculated from the captured price snapshot using the configured basis-point value. Author earnings are the remainder.
- A captured sale creates one `Royalty` in `ACCRUED` state.
- Finance staff must review and mark the royalty `PAYABLE` before preparing a payout.
- Payouts are **manual records only**. FOLIO does not initiate bank transfers or connect to a payout/banking provider in this phase. An operator must complete the transfer outside FOLIO and record its external reference; the UI/API status records that assertion.
- GST, TDS, withholding, invoices, settlement reconciliation, disputes/chargebacks, bank-account verification and accounting exports are not implemented. These require India-specific legal and tax review.

## Required live setup and acceptance

1. Obtain an eligible Razorpay merchant account and complete its onboarding/KYC with Razorpay.
2. Configure test keys, test webhook secret and test webhook events. Confirm the exact webhook URL and keep `RAZORPAY_WEBHOOK_SECRET` separate from the API key secret.
3. Configure the platform commission rate only after the author commercial terms have been approved.
4. Complete Prisma schema validation, generate Prisma Client, apply migrations to an existing DB and a clean DB baseline, and test the complete API/web build.
5. Test success, failure, late authorisation/capture, duplicate and out-of-order events, `order.paid` and `payment.captured` payloads, worker crash/restart, multiple workers, stale-lock reclaim, retry backoff and cap, audited manual retry, poison events, provider timeout, local DB outage after provider acceptance, partial/full refunds, refund retries, payout/refund races and account/entitlement access boundaries.
6. Deploy the API and `pnpm payments:worker` as separate supervised processes. Monitor queue age, retry count, stale locks, failed poison events and reconciliation backlog; alert on worker downtime and finance actions. Establish support procedures and segregation of duties for refund and payout operations.
7. Have Indian counsel and a tax professional review author agreements, marketplace terms, refund/cancellation policy, GST/TDS treatment, consumer disclosures and Razorpay eligibility before live payments.

**Status:** Source implementation added; no test or live Razorpay account has been run in this environment. Do not enable live transactions until every required item above is verified.
