# FOLIO security baseline

## Implemented in source
- Helmet response headers with a restrictive baseline Content Security Policy.
- Credentialed CORS limited to the configured `WEB_URL` origin.
- Origin enforcement on state-changing requests. POST/PUT/PATCH/DELETE browser requests must carry the exact configured Origin; cross-site Fetch Metadata is rejected. This is a baseline CSRF defence, not a substitute for a complete threat-modelled design for every future client.
- Redis-backed atomic fixed-window rate limiting for registration, login, email verification, verification resend and password recovery. The guard fails closed when Redis is unavailable.
- Separate liveness and readiness endpoints. Readiness checks PostgreSQL and Redis.
- Argon2id password hashing and dummy-hash verification for unknown login accounts.
- One-time, hashed email-verification and password-reset tokens.
- Opaque database-backed sessions, inventory and owner-scoped revocation.
- Password reset revokes all active sessions in the same database transaction.
- Profile and author dashboard routes use server-side session and role guards.

## Required before public production deployment
- Run a formal threat model and independent penetration test.
- Execute unit, integration, browser and security tests; none has been run in this environment.
- Integrate/configure a transactional email provider, verify SPF/DKIM/DMARC and test delivery, bounce handling and operational alerts.
- Add MFA for staff, step-up authentication for sensitive actions and account recovery alerts.
- Review cookie domain, HTTPS termination, proxy trust, same-site deployment topology and CORS origins for the actual deployment.
- Add CSRF tests for browser and any future alternate clients.
- Add a secrets manager, key rotation, log redaction, dependency scanning, SAST/DAST, backup/restore drills and incident-response runbooks.
- Ensure rate-limit keys and proxy-derived client IPs are trustworthy; configure trusted proxies only for known reverse proxies.
- Add audit events for all security-sensitive changes and protect audit retention from application-level modification.
- Add account abuse monitoring, rate-limit tuning and alerting without enabling denial-of-service against victims.

## Important limitation
The Redis limiter is a baseline shared limiter, not a complete abuse-prevention programme. It must be load-tested and tuned. Source-level controls are not evidence of production security. Do not deploy this snapshot as production-ready.
