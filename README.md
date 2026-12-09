# Nebula Node website

Landing page for Nebula Node, an AI infrastructure intelligence platform.

## What is here

`index.html` remains the supplied self-contained page. `server.js` adds a same-origin Express backend, `db.js` owns SQLite persistence, and `tests/backend.test.mjs` covers the core API behavior. The visual layer and existing layout are unchanged.

## Run locally

```bash
cp .env.example .env
npm install
npm test
npm start
```

Open `http://localhost:3000`. The SQLite database is created at `DATABASE_PATH` and is ignored by Git. Without SMTP settings, enquiries are still persisted and the API reports `email_status: not_configured`.

## API

Public endpoints are `POST /api/design-partner` and `POST /api/contact`. Both require the JSON payload shape already produced by the frontend and apply server-side validation, rate limiting, and honeypot handling. `POST /api/analytics` stores page views, CTA events, form events, and conversions with UTM/referrer attribution.

Lead monitoring uses `GET /api/admin/leads` and `PATCH /api/admin/leads/:id/status`. Supply `Authorization: Bearer $ADMIN_API_TOKEN`. Supported statuses are `new`, `contacted`, `qualified`, `converted`, and `closed`.

`GET /api/health` is unauthenticated for deployment health checks.

## Email

Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`, and `TEAM_EMAIL`. A new enquiry is stored first, then the team receives the full enquiry and the visitor receives an acknowledgement. Email delivery failures do not delete the lead; `email_status` records `sent`, `failed`, or `not_configured`.

## Deployment

Deploy the project as a Node 20+ process with a persistent volume for `DATABASE_PATH`. Set a long random `ADMIN_API_TOKEN` and `ANALYTICS_SALT` in the platform secret manager. Set `PUBLIC_BASE_URL`, configure SMTP, run `npm ci`, and start with `npm start`. Expose the configured `PORT` and use `/api/health` as the health check. Put HTTPS and backups in front of production SQLite; for high write volume, migrate the `db.js` query layer to managed Postgres without changing the API contract.
