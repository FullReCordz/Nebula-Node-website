# Nebula Node backend integration outcomes

## Enquiries are persisted securely

- Design Partner and General Contact submissions are accepted through same-origin API endpoints.
- Server-side validation rejects malformed, oversized, or unsupported fields.
- Valid enquiries persist in SQLite with form type, status, timestamps, attribution, and hashed request IP.
- Honeypot submissions do not create lead records.

## Notifications are handled safely

- Team notifications are attempted through SMTP when configured.
- Visitor acknowledgement emails are attempted through SMTP when configured.
- Email failures do not remove persisted enquiries and are recorded for monitoring.

## Lead monitoring is authorized

- Authorized operators can list enquiries and filter by status/type.
- Authorized operators can update lead statuses.
- Requests without the configured bearer token are rejected.

## Analytics is captured

- Page views, traffic attribution, CTA interactions, form starts, form submissions, and conversions are accepted and persisted.
- Analytics endpoints are rate limited and avoid storing raw IP addresses.

## Validation and handover

- Automated backend tests cover health, validation, persistence, auth, status updates, and analytics.
- README documents setup, endpoints, environment variables, deployment, and SMTP configuration.
