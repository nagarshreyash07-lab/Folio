# Notifications and engagement — Phase 12

## In-app inbox

- Authenticated inbox with newest-first pagination (30 per page), unread count, per-item read state and mark-all-read.
- User-scoped queries and updates; notification identifiers cannot be used to read or alter another account's inbox.
- Email preference is independently configurable; the in-app inbox remains enabled when email is disabled.

## Events currently connected

- Verified review submitted → publication creator.
- Author response → original reviewer.
- Moderation action on a review → reviewer.
- User report resolution → reporter.
- Verified captured purchase and entitlement activation → buyer and author.

Notifications generated as part of payment settlement are inserted in the same database transaction as the entitlement/financial state transition, preventing a successful purchase from silently losing its notification on a later process crash. Community notifications are emitted after the associated review/response mutation, or inside the moderation transaction where applicable.

## Email outbox

- Durable notification rows double as the email outbox; email delivery is separate from the user-facing inbox state.
- `pnpm notifications:worker` claims work using PostgreSQL `FOR UPDATE SKIP LOCKED`, with 5-minute stale-lock recovery, bounded exponential retry, and an eight-attempt terminal failure state.
- Worker checks current email preference immediately before sending, so opting out also suppresses queued messages that have not yet been delivered.
- Resend credentials are server-only. Missing credentials or provider errors never mark a message as sent.

## API

- `GET /api/v1/me/notifications?page=1`
- `PATCH /api/v1/me/notifications/:id/read`
- `POST /api/v1/me/notifications/read-all`
- `GET /api/v1/me/notifications/preferences`
- `PATCH /api/v1/me/notifications/preferences` with `{ "emailEnabled": true }`

## Operations and limitations

- Apply migration `20261224120000_notifications_engagement` before starting the API or worker.
- Run the notification worker as a supervised long-running process; monitor queue age and `FAILED` records.
- Email content is intentionally plain text. Delivery-provider acceptance is not proof of inbox placement.
- No push notifications, SMS, digest scheduling, user-configurable per-event categories, admin broadcast composer, or frontend real-time websocket updates are included in this phase.
- Integration/runtime acceptance still requires a PostgreSQL environment, generated Prisma Client, installed workspace dependencies, Resend sandbox configuration, and tests for concurrent claims, retries, opt-out races, worker crashes and duplicate events.
