# Feishu/Lark Connector Spec

## Setup
- Provider id: `lark`.
- Setup payload: `setupType: "local_cli"`.
- Credentials live in the authenticated `lark-cli` profile on the local bridge host.
- Cloud stores connector state and bridge association, not Lark tokens.
- Readiness surfaces separate checks for IM read, IM send dry-run, Calendar read, and Calendar write dry-run.

## Sync
- Worker tasks: `SyncLarkMessages`, `SyncLarkCalendar`.
- IM sync uses `lark-cli im` commands.
- Calendar sync uses `lark-cli calendar +agenda`.
- Output: `sourceItem`, `normalizedInboxItem`, `auditLog`, `cursor`, `error`.

## Writes
- IM send uses `lark-cli im +messages-send --chat-id <oc_...> --text <text>`.
- IM reply uses `lark-cli im +messages-reply --message-id <om_...> --text <text>` when a synced parent message id is available.
- IM write commands must not pass `--format`; the current `lark-cli` IM write shortcuts do not support that flag.
- IM send readiness uses `lark-cli im +messages-send --chat-id <oc_...> --text "Nerva capability check" --dry-run`; external writes still run only after policy/audit and may return an `im_send` authorization action if the real provider rejects missing scope.
- Calendar create/update uses `lark-cli calendar +create` and `lark-cli calendar +update`.
- Calendar write authorization requests `calendar:calendar.event:read calendar:calendar.event:create calendar:calendar.event:update` together so a single Feishu approval repairs both agenda verification and create/update writes.
- Schedule-impacting calendar writes require approval.
- Low-risk IM writes may auto-execute after policy and audit.

## Failures
- Bridge offline, `lark-cli` missing, unauthenticated profile, command failure, duplicate provider event.

## Fixtures
- Source event: `../fixtures/lark-message.json`.
- Calendar event: `../fixtures/lark-calendar-event.json`.
- Write result: `../fixtures/lark-send-result.json`.
