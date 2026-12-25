# FOLIO Identity and Access Foundation

## Authentication flow

1. Registration normalises email and hashes the password with Argon2id. New accounts remain `PENDING_VERIFICATION` and receive the baseline `READER` role.
2. A cryptographically random, one-time email verification token is generated. PostgreSQL stores only its SHA-256 hash and expiry.
3. Verification atomically consumes the token and activates only an account still in `PENDING_VERIFICATION`.
4. Login performs an Argon2id verification for both known and unknown email addresses, then checks account eligibility. A successful login creates a random opaque session token; PostgreSQL stores only its SHA-256 hash.
5. The raw session token is placed in an HttpOnly cookie. It is not returned in JSON.
6. Protected routes resolve the cookie against PostgreSQL on every request. Logout and password reset revoke server-side sessions.

## Authentication API routes

| Method | Route | Access | Purpose |
|---|---|---|---|
| POST | `/api/v1/auth/register` | Public | Create pending reader account |
| POST | `/api/v1/auth/verify-email` | Public | Consume verification token |
| POST | `/api/v1/auth/verify-email/resend` | Public | Request a new verification token |
| POST | `/api/v1/auth/password/forgot` | Public | Request password reset |
| POST | `/api/v1/auth/password/reset` | Public | Consume one-time reset token and change password |
| POST | `/api/v1/auth/login` | Public | Create session cookie |
| POST | `/api/v1/auth/logout` | Session | Revoke current session |
| GET | `/api/v1/auth/me` | Session | Return current account identity |
| GET | `/api/v1/auth/sessions` | Session | List active sessions |
| POST | `/api/v1/auth/sessions/:sessionId/revoke` | Session | Revoke an owned session |
| POST | `/api/v1/auth/sessions/revoke-others` | Session | Revoke other active sessions |

## Profile and creator API routes

| Method | Route | Access | Purpose |
|---|---|---|---|
| GET | `/api/v1/profile/me` | Session | Read own profile and roles |
| PATCH | `/api/v1/profile/me` | Session | Update own display name and biography |
| POST | `/api/v1/profile/me/author` | Session | Enable self-service AUTHOR role |
| GET | `/api/v1/author/dashboard` | Session + AUTHOR | Read own publication counts and recent publications |

The self-service onboarding endpoint can assign only `AUTHOR`. Reviewer, moderator and administrative roles must never be self-assigned. Publisher onboarding and verification require a separate review workflow and are not yet implemented.

## Passwords, tokens and sessions

- Passwords use Argon2id. Current settings are approximately 19 MiB memory cost, two iterations and one lane; these are a baseline and must be benchmarked on production hardware.
- Verification and password-reset tokens contain 32 random bytes. Only SHA-256 token hashes are stored.
- Email-verification tokens expire after 24 hours. Password-reset tokens expire after 30 minutes.
- Reset tokens are single-use. A newer reset request consumes older outstanding reset tokens.
- Password reset hashes the new password before opening the transaction, then atomically consumes the token, updates the password, revokes all active sessions and consumes other outstanding reset tokens.
- Session tokens contain 32 random bytes and only the SHA-256 hash is stored. Session expiry is seven days.
- The cookie is HttpOnly, SameSite=Lax, Secure in production and scoped to `/`.
- Session activity (`lastSeenAt`) is updated at most once every five minutes to avoid a database write on each authenticated request.
- Session inventory returns user-agent information and timestamps only. User-agent data can still be identifying; define retention before production.

## Transactional email

The API uses a small Resend HTTP API adapter with Node's built-in `fetch`; no provider SDK is required. Configure `RESEND_API_KEY`, `RESEND_FROM_EMAIL` and `WEB_URL`. The sender domain must be configured with the provider before launch. In development without provider credentials, one-time tokens are written to API logs for local testing only. Production must never use this development behavior. Provider failures are logged; delivery, retries and monitoring must be validated before release.

## Authorisation model

`SessionGuard` authenticates the server-side session. `RolesGuard` enforces role metadata on backend routes. The browser does not grant permissions by hiding or displaying controls. Newly registered accounts receive `READER`; users may enable `AUTHOR` through the account API. The role table remains a string-based RBAC foundation; a fine-grained permission model, controlled privileged-role provisioning and audit enforcement are still required.

## Important limitations

- Source implementation is not runtime verification. The current development environment did not have project dependencies, PostgreSQL, Redis or Docker available.
- The frontend account, verification, password recovery and author workspace pages are implemented in source but have not passed a production build or browser end-to-end test.
- The frontend `/verify-email` and `/reset-password` pages consume tokens from URL query parameters. Production deployment must use HTTPS and review referrer/logging behavior.
- Account authentication is not publication authorization. Every protected content request must separately verify active account status, publication state, current approved licence, applicable `ONLINE_READING` right, valid entitlement and reading-session policy.
- Do not deploy this identity foundation to production until migrations, tests, email delivery, operational monitoring, secrets, cookie/proxy configuration and security review have passed.
