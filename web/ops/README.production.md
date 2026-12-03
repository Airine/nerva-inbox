# Self-hosting Nerva Inbox

## Deployment scope

This deployment profile is for one trusted owner and one persistent Node process.
It is not a multi-tenant SaaS release. Do not scale the app, run PM2 cluster mode,
deploy to a request-scoped/serverless runtime, or run two releases against the
same database. The runtime uses a Postgres snapshot with a single-writer lock.

The release scope is authenticated inbox review, handling records, RSS reads,
secret-authenticated email-forwarding ingestion, and manual message-to-task conversion.
Task creation is idempotent per source message and archives the source on
success. One-hour snoozing persists its expiry and makes the message visible
again on the next inbox refresh after expiry; it does not send a notification.
Archive and snooze can be undone through restore, which does not undo an
external send. Connector credentials and snapshot data
require encryption at rest. Artifacts require a persistent, private filesystem.
Draft generation additionally requires a separately configured Codex runtime;
the stock container does not install Codex, `lark-cli`, or desktop automation.
Missing runtimes must be reported as unavailable, not as a successful AI result.
**Separate runtime folders do not provide OS isolation. Do not enable agent
execution in the application container merely by setting HOME/workdir paths.**
Any future Codex-enabled profile also needs an isolated OS/container identity,
an absolute `NERVA_CODEX_RUNTIME_HOME` distinct from the service HOME, and an
absolute `NERVA_CODEX_WORKDIR` distinct from the service working directory.
Service environment credentials must not be inherited by the agent subprocess.
Use dedicated runtime credentials, never the application's database or access
secrets. A read-only agent sandbox is not a credential isolation boundary.

External sends and calendar writes remain disabled with
`NERVA_ALLOW_EXTERNAL_WRITES=false`. Production IMAP sync is not accepted: the
legacy connector lacks full mailbox UID/UIDVALIDITY and MIME handling. WeChat,
background sync without an open browser, push follow-up reminders, and
multi-user collaboration are not production-complete. Do not advertise them as
available. A green unit test run alone is not production acceptance.

## Prepare a release

Run from the `web` directory. Use a reviewed release commit and a unique image
tag; keep the previous image until the replacement passes acceptance.

```sh
npm ci
npm run verify:production
npm run test:postgres
# test:postgres uses initdb to create its own disposable local cluster; it does
# not accept the production DATABASE_URL. PostgreSQL CLI tools are required.
npm run test:http
# test:http requires the built standalone output and starts its own temporary
# Postgres cluster and Node server. It exercises cross-route persistence and
# restart behavior. --serve is only for a temporary local browser fixture.
```

Existing `smoke:*` scripts often modify connector configuration, inbox state, or
external accounts. Many default to `localhost:3100`, and some restore hardcoded
local CLI settings. Do not run the old suite against a live instance. Review
each script and use an isolated server, database, and fake account fixtures.

Copy `ops/.env.production.example` to a private path **outside the checkout**.
Give the file mode `0600`. Generate distinct random access, database, and
encryption values, for example with `openssl rand -hex 32`. Do not reuse the
access token for webhooks or the bridge. Set `DATABASE_URL` to the Compose `db`
hostname and URL-encode any reserved password characters. The template uses
hex-generated passwords to avoid those characters. Optional webhook and bridge
secrets may remain empty, leaving those capabilities disabled.
When email ingestion is enabled, set `NERVA_EMAIL_FORWARDING_DOMAIN` to the real
domain whose mail-routing rule delivers to this Worker; the preflight rejects
an empty, malformed, or placeholder domain.

`NERVA_STATE_ENCRYPTION_KEY` is a 64-character hex key. Save a recoverable copy
in an approved secret store, separate from database backups. A lost key makes
encrypted snapshots unrecoverable. Do not rotate it by merely replacing the
environment value: use a separately tested decrypt/re-encrypt migration. TLS
and disk/backup encryption are still required; the key does not encrypt runtime
trace files in the artifact volume.

```sh
export ENV_FILE=/absolute/private/path/nerva-production.env
node --env-file="$ENV_FILE" scripts/doctor-production.mjs
docker compose --env-file "$ENV_FILE" -f ops/compose.production.yml config --quiet
docker compose --env-file "$ENV_FILE" -f ops/compose.production.yml build app
```

The image runs as UID/GID `10001`, with a read-only root filesystem and a
persistent artifact volume. Postgres has its own persistent volume and no host
port. The app binds only `127.0.0.1:3100` on the host. Use an explicitly approved
TLS reverse proxy or named tunnel; do not bind it directly to a public address.
Pin the verified application image digest for deployment. The base image tags
track a supported major line; record their resolved digests in the release
record and rebuild for security updates.

## Start and verify

Only start after the target host, domain, owner, secret storage, backup policy,
and existing-service replacement have been confirmed.

```sh
docker compose --env-file "$ENV_FILE" -f ops/compose.production.yml up -d
docker compose --env-file "$ENV_FILE" -f ops/compose.production.yml ps
docker compose --env-file "$ENV_FILE" -f ops/compose.production.yml exec -T app \
  node scripts/doctor-production.mjs --check-storage --check-health \
  --base-url http://127.0.0.1:3000
```

`GET /api/health` is a minimal readiness endpoint. A healthy response must be
HTTP 200 with `status: "ready"` (or `"ok"`). It must not reveal connection
strings, tokens, paths, or inbox contents. A failed database connection,
or single-writer lock blocks API readiness. The Docker health check additionally
checks storage access; it is not a substitute for an external uptime/alerting service.

Before enabling the public endpoint, verify:

Open the clean HTTPS URL and enter the owner's token in the UI password field.
Do not distribute `?token=...` links: the initial HTML request can expose the
query string to proxy logs even if JavaScript later removes it. The temporary
`#token=...` migration path is client-only and immediately cleared, but manual
token entry is preferred. The token is retained only in that tab's session
storage and attached to same-origin API requests, not to third-party resources.

- Missing and incorrect credentials cannot read inbox/API data or mutate state.
- Owner login works over HTTPS without putting a token in the URL or logs.
- External writes remain blocked even for authenticated requests; the UI does not claim
  a send succeeded. Review and copy a draft without sending it.
- Import a synthetic email through the secret-authenticated webhook and a harmless RSS item,
  handle/archive each, and restart the app. Confirm state survives the restart.
- Start a second instance against the same disposable database and confirm its
  readiness is rejected. Do not test this by launching another production app.
- Stop the disposable database and confirm failed persistence cannot produce a
  success response. Recover it and confirm the app can become ready again.
- A backup restores into an isolated environment with the corresponding key and
  artifacts. Confirm the restored messages, handling records, and readiness.

Record the actual results, source commit, image digest, configuration version
(not secret values), database version, and rollback image in the release record.
Do not mark the release complete until these checks run on the chosen host.

## Consistent backups

Pause inbound traffic and stop the **app only** before a coordinated backup.
Keep Postgres running. Stopping the app avoids a mismatch between the JSON
snapshot and artifacts. Ensure upstream email routing defers or queues mail
during maintenance; do not let it permanently reject legitimate mail.

Use an encrypted backup destination with a retention policy. The commands below
use a private local staging directory; they do not upload data anywhere.

```sh
umask 077
BACKUP_DIR=/absolute/private/backups/nerva-REPLACE_WITH_TIMESTAMP
mkdir -p "$BACKUP_DIR"
docker compose --env-file "$ENV_FILE" -f ops/compose.production.yml stop app
docker compose --env-file "$ENV_FILE" -f ops/compose.production.yml exec -T db \
  pg_dump -U nerva -d nerva_inbox --format=custom > "$BACKUP_DIR/database.dump"
# cp works with the stopped app container, retaining a coordinated artifact copy.
docker compose --env-file "$ENV_FILE" -f ops/compose.production.yml cp \
  app:/var/lib/nerva/artifacts "$BACKUP_DIR/artifacts"
docker compose --env-file "$ENV_FILE" -f ops/compose.production.yml start app
```

Check every exit code and do not accept empty/incomplete dumps. Inspect the dump
with `pg_restore --list`, compute checksums, then encrypt/move the backup according
to the chosen policy. Store the matching encryption-key version separately.
The database contains sensitive message content; artifacts can contain prompts,
outputs, and traces. Neither belongs in Git or an unapproved cloud bucket.

## Restore rehearsal and rollback

Restore first into a **separate Compose project and empty database/volumes**,
with no inbound routing and external writes disabled. Use a separate env file,
image tag, and HTTP port. Set `RESTORE_PROJECT=nerva-restore-check` and use
`-p "$RESTORE_PROJECT"` on every Compose command. Start only its `db`, then:

```sh
docker compose -p "$RESTORE_PROJECT" --env-file "$RESTORE_ENV_FILE" \
  -f ops/compose.production.yml exec -T db \
  pg_restore -U nerva -d nerva_inbox --no-owner --no-privileges --exit-on-error \
  < "$BACKUP_DIR/database.dump"
docker compose -p "$RESTORE_PROJECT" --env-file "$RESTORE_ENV_FILE" \
  -f ops/compose.production.yml create app
docker compose -p "$RESTORE_PROJECT" --env-file "$RESTORE_ENV_FILE" \
  -f ops/compose.production.yml cp "$BACKUP_DIR/artifacts/." app:/var/lib/nerva/artifacts
```

Ensure restored artifact ownership is UID/GID `10001` before starting. Use the
matching encryption key, start that isolated app, run readiness, and verify
selected records manually. Never use `pg_restore --clean` against production as
a rehearsal. Never run `docker compose down -v` on a production project.

For an application-only rollback, stop the failed app and select the previous
verified image digest in the private env file. Start one instance and verify
readiness plus persisted state before reopening traffic. Do not run old and new
instances together. If storage/schema changed, use the documented compatible
migration or restore a coordinated backup into fresh volumes; the old code may
not be able to read encrypted/new-format state. Restoring an older backup loses
post-backup changes and needs explicit owner approval.

## Boundaries not certified by these files

This runbook and packaging do not provision a production host, domain, TLS,
monitoring, remote backups, or connector credentials. Container build, real-account ingestion,
restoration, and public endpoint verification must be reported separately from
local code tests. Keep external writes disabled until a later release has
verified approval binding, durable pre-send intent, duplicate-send protection,
and unknown-outcome recovery for each supported connector.
