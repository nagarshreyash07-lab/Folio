# Setup after this update

1. In your own `.env`, set `CLAMAV_HOST=localhost`.
2. `docker compose up -d` (first ClamAV start downloads virus definitions and can take several minutes).
3. `pnpm install && pnpm prisma generate && pnpm db:seed-roles`
On a new, empty local database, create the tables first with `pnpm prisma db push` (the repo has no migrations).
4. `pnpm -r build && pnpm -r test`, then `pnpm dev`.
5. Make the admin (registered, email-verified account): `pnpm admin:grant you@example.com`
6. Books already stuck in draft: Author > Manuscripts > "Scan again".

## Signing up locally

Without Resend configured, no email is sent. Copy the `FOLIO DEV EMAIL VERIFICATION` link from the API terminal, open it, click Verify, then sign in.

## Folio Coins

Buyers can tick "Use my Folio Coins" at checkout. Run `pnpm payments:worker`: it returns coins from orders left unpaid for 24 hours.
Test with Razorpay test keys only.

# Flow

Upload > save price > apply for rights (author) > claim, download manuscript, approve (admin) > Publish (admin, same Review page).

An admin cannot review or publish their own book, so use a separate account for authoring.
The first admin is SUPER_ADMINISTRATOR and can add others from the Admin page.

Not verified: no build or tests were run, only a TypeScript syntax check.
