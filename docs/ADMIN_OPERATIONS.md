# Administration, analytics and platform operations — Phase 13

## Administrator access

- New API routes are protected by the existing session guard and `ADMINISTRATOR` / `SUPER_ADMINISTRATOR` role guard.
- The administrator web workspace is `/admin`; the API remains the authority and does not trust client-side role checks.
- The workspace exposes platform counts, 30-day INR payment/royalty summaries, recent orders and publications, user management, and recent audit events.

## API

- `GET /api/v1/admin/overview` — aggregate platform counters and 30-day financial totals.
- `GET /api/v1/admin/users?page=1&search=` — paginated directory, searchable by email or display name.
- `PATCH /api/v1/admin/users/:id/status` — `{ "status": "SUSPENDED", "reason": "..." }` or `{ "status": "ACTIVE", "reason": "..." }`.
- `GET /api/v1/admin/audit?page=1` — newest-first audit events, including hash-chain pointers.

## Account safety

- Administrators cannot change their own account status through this route.
- `PENDING_VERIFICATION`, `DELETION_REQUESTED` and `DELETED` accounts cannot be toggled here.
- Existing administrator and super-administrator accounts are excluded from this workflow.
- Suspending an account revokes its active sessions in the same database transaction as the status change.
- Every status change appends a hash-linked audit event, serialized using the same PostgreSQL advisory lock convention used by the existing audit writer.
- Reactivation does not restore old sessions; the user must authenticate again.

## Financial interpretation

- Sales and platform commission are aggregated from paid orders with a `paidAt` timestamp in the last 30 days.
- Author royalty and payout totals use their respective creation dates and current recorded values/statuses. They are operational summaries, not a double-entry ledger, tax statement, or substitute for reconciliation with Razorpay and bank records.
- Amounts are represented as integer minor units in the API and formatted as INR in the initial dashboard, matching the current checkout scope.

## Operational gaps and acceptance

- This phase does not add automated payout execution, accounting exports, alert delivery, a background health monitor, backup/restore, or CI/CD deployment controls.
- The audit explorer is read-only; audit verification/export tooling and immutable external retention remain required for stronger compliance.
- Search is bounded and paginated; add database indexes or dedicated search if user volume grows materially.
- Apply all prior migrations before testing. Run Prisma validation, generated-client typecheck, API/web tests, PostgreSQL integration tests, and production builds in a provisioned environment.
- Verify privileged role assignment through the operator-controlled provisioning process; this dashboard does not grant roles.
