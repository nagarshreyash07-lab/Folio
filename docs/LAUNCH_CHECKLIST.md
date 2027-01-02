# Launch checklist

## Before launch
- [ ] CI green, including the migration drift check
- [ ] Razorpay test keys: purchase, resale, coin withdrawal, full and partial refund, royalty review, payout
- [ ] New-book split is Folio 10%, author 90% (check `.env` on every host)
- [ ] Staging that mirrors production, with its own database, buckets and test keys
- [ ] Backup taken AND restored into an empty database (scripts/backup-postgres.sh, restore-postgres.sh); object storage backed up too
- [ ] Error monitoring and alerts for API, three workers, /health/ready, disk and webhook failures
- [ ] Browser tests on desktop and phone: sign up, publish, buy, read, resell, read offline
- [ ] Privacy policy, refund policy and terms published after legal review
- [ ] Live Razorpay keys and webhook secret set only on the production host

## Release and rollback
1. Tag the release. Back up the database.
2. Run `pnpm db:deploy`, then deploy API, workers, web in that order.
3. Check /health/ready and one test sign-in.
4. To roll back, redeploy the previous tag. Current migrations only add things, so old code keeps working.
   Restore the backup only if data was damaged; it loses everything since it was taken, including payments.

## Questions for a lawyer (India)
- Do Folio Coins count as a prepaid payment instrument or stored value under RBI rules?
- Does allowing withdrawal of coins change that answer, or need KYC?
- Tax: GST on sales and resales, TDS on author and seller payouts, who issues invoices.
- May a licensed e-book be resold, and what must the author agree to?
- Refund rights, data protection duties (DPDP Act), users under 18.

## Release checks run on 1 January 2027 (Linux sandbox, not your machine)
- [x] Frozen install, typecheck and build of API and web; Android typecheck and bundle export
- [x] API tests including real PostgreSQL 16; web and mobile unit tests
- [x] All migrations apply to an empty database; no schema drift apart from partial indexes
- [x] Browser: sign in, save offline, read with network off, encrypted storage check
- [ ] Anything needing Razorpay, object storage, ClamAV, email or an Android device

## Decisions still needed before launch
- [ ] Which coins can be withdrawn (both sources are off)
- [ ] What a fully refunded resale does to the seller's book and coins
- [ ] Maximum resales per copy
