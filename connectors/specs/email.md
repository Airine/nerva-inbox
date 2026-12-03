# Email Connector Spec

## Setup
- Provider id: `email`.
- V1 default setup payload: `setupType: "email_forwarding"`, `mode: "forwarding"`.
- The user enters a source mailbox and Nerva generates a private forwarding alias, for example `owner_example_com.a1b2c3@inbox.example.test`.
- Gmail and other mailbox providers are configured by the user through their own forwarding/filter UI.
- Secondary setup path: `setupType: "local_cli_mail"`, `mode: "lark_mail"`, backed by authenticated `lark-cli mail` on the local bridge host.
- Advanced fallback: `setupType: "email_config"`, `mode: "imap_smtp"`. This is not the Gmail primary path in V1.
- Webhook shared secrets and IMAP/SMTP/app-password secrets live in encrypted cloud connector config.

## Cloudflare Email Routing
- Cloudflare handles real MX/domain email receipt. The domain must be onboarded in Cloudflare Email Routing so Cloudflare adds the required MX, SPF, and DKIM DNS records.
- Route alias patterns to a Cloudflare Email Worker using Email Routing rules with action `Send to a Worker`.
- Worker template: `../cloudflare/email-routing-worker`.
- Worker secret: `NERVA_EMAIL_INBOUND_SECRET`.
- Worker var: `NERVA_INBOUND_URL=https://<nerva-host>/api/email/inbound/cloudflare`.
- Nerva route: `POST /api/email/inbound/cloudflare`.
- Cloudflare payload maps `message.from`, `message.to`, `message.headers`, `message.raw`, and `message.rawSize` to Nerva's signed inbound email adapter.

## Sync
- Forwarding worker input: signed inbound email webhook payload or raw MIME wrapper.
- Webhook route: `POST /api/email/inbound`.
- Cloudflare webhook route: `POST /api/email/inbound/cloudflare`.
- Alias route: `POST /api/connectors/email/forwarding-address`.
- `lark_mail` sync command: `lark-cli mail +triage [--mailbox <address>] --format json`, followed by `lark-cli mail +message [--mailbox <address>] --message-id <id> --format json`.
- Output: `sourceItem`, `normalizedInboxItem`, `auditLog`, `cursor`, `error`.
- Deduplicate by `Message-ID`, provider message id, and configured forwarding alias.
- Verification/test emails mark `verificationStatus: "verified"` and write `email_forwarding_verification_received`.

## Writes
- Email V1 is read/triage-first. Sending as the user is deferred to a later Gmail OAuth, SMTP fallback, or `lark-cli mail` write adapter.
- Any future writes must go through policy and audit before provider execution.

## Failures
- Missing/invalid webhook signature.
- Unknown forwarding alias.
- Alias not verified.
- Duplicate message.
- `lark-cli mail` unavailable or unauthenticated.
- IMAP/SMTP auth failure for advanced fallback.

## Audit Events
- `email_forwarding_alias_created`.
- `email_forwarding_verification_received`.
- `email_inbound_received`.
- `connector_sync`.
- `connector_sync_duplicate`.

## Fixtures
- Source event: `../fixtures/email-message.json`.
- Forwarding verification: `../fixtures/email-forwarding-verification.json`.
- Forwarded message: `../fixtures/email-forwarded-message.json`.
- Write result: `../fixtures/email-send-result.json`.
