# Nebula Node backend integration plan

## Scope

Keep the supplied single-page frontend visually unchanged. Add a same-origin Express service that serves the page, stores public enquiries and analytics events in SQLite, sends optional SMTP notifications, and exposes token-protected lead monitoring endpoints.

## Structure

- `server.js`: HTTP server, middleware, public enquiry/analytics routes, protected lead routes, static serving.
- `db.js`: SQLite connection, schema creation, enquiry/event queries, status updates.
- `tests/backend.test.mjs`: request-level regression tests using an isolated temporary SQLite database.
- `data/`: runtime SQLite data, ignored from version control.
- `index.html`: existing delivered page; only its backend integration block is changed from demo mode to live same-origin calls.

## Security decisions

- Server-side Zod validation and bounded field sizes.
- Helmet security headers and JSON-only public mutation endpoints.
- IP-based rate limits for enquiries and analytics; raw IPs are not stored.
- Honeypot rejection for automated submissions.
- Bearer token authorization for lead monitoring and status updates.
- Secrets are environment variables and are never committed.

## Functional behavior

- Design-partner and contact enquiries are stored before email delivery is attempted.
- Team notification and visitor acknowledgement use SMTP when configured.
- Missing SMTP configuration does not lose a stored enquiry; email status is recorded as pending/configuration-missing.
- Analytics captures page views, CTA events, form starts, submissions, and conversion events.
- The existing UI and interaction copy remain intact.
