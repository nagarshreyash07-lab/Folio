# FOLIO: remaining work

Work through these in order. After each item run build and tests and fix failures before moving on. Do not rewrite working modules. Money is integer paise.

## 0. Make the current code pass
`pnpm install && pnpm prisma generate && pnpm -r build && pnpm -r test`, then apply migrations to a disposable database and check for Prisma schema drift.
The phase 15 code (resale policy, wallet ledger, rewards, redemption helpers, new pages) has never been built or run.

## 1. Coin spending at checkout
`transfers/coin-redemption.ts` is not connected. Store coins used on the order (migration and amount constraints), charge Razorpay the reduced amount, verify that amount on capture, release coins on failure, expiry and full refund. Keep seller and author amounts based on the full price.

## 2. Money and resale
- Withdrawal requests (minimum ₹1,000), payout tracking, failed payouts, reconciliation. Only rupee earnings are withdrawable; reward coins are not.
- Pending and locked balances, partial refunds, resale limits.

## 3. Admin
Policies, commissions, coin settings, withdrawals, refunds, disputes, suspicious activity, ownership records. Permission-controlled and audited.

## 4. Design
Homepage (featured, recent, author spotlights, recommendations), marketplace filters, sorting and price comparison, book page, navigation, loading animations, original artwork, mobile and accessibility checks. Terms prompt for existing accounts.

## 5. Release
The 20 test flows in the brief, security review, documentation, environment setup, final report separating implemented, tested, partial and external items.

Never fake a payment or payout.
