# Community, reviews and moderation (Phase 11)

## Review eligibility
A reader may submit one review per publication when they hold an active, unexpired entitlement whose source is `PURCHASE` or `TRANSFER`. Free claims and administrative grants do not qualify as verified purchases. The publication must remain published. Ratings are integers from 1 to 5; review body length is 20–4,000 characters.

## API
- `GET /api/v1/publications/:publicationId/reviews?page=1` — published reviews, display names, author responses and average rating.
- `POST /api/v1/me/reviews/:publicationId` — `{ entitlementId, rating, title?, body }`.
- `POST /api/v1/me/reviews/:reviewId/response` — `{ response }`; only the publication creator may respond.
- `POST /api/v1/me/reviews/:reviewId/report` — `{ reason, details? }`.
- `POST /api/v1/me/reports/users/:userId` — `{ reason, details? }`.
- `GET /api/v1/admin/moderation/queue` — open review and user reports; administrator roles only.
- `POST /api/v1/admin/moderation/reviews/:reviewId` — `{ action: HIDE|REMOVE|RESTORE, reason }`.
- `POST /api/v1/admin/moderation/user-reports/:reportId/resolve` — `{ status: DISMISSED|ACTIONED, reason }`.

## Safety and limits
Review and report text is length-bounded and stripped of HTML tags/control characters. Unique constraints prevent duplicate reviews and repeated reports by the same reporter. Moderation actions are audited. Review reporting is not an automatic takedown mechanism; administrators make the decision. This phase does not yet implement automated spam detection, per-user report throttling, notifications, or a frontend moderation console.
