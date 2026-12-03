# Local Desktop Automation Fallback

## Purpose

Some connectors can read through an API but cannot write to every target through that API. V1 uses a local desktop automation fallback for those cases, especially:

- Feishu/Lark external cross-tenant direct messages blocked by OpenAPI.
- WeChat sends while the managed WTAPI/ChuAPI path remains paused.

The cloud API must never mark a fallback send as completed unless the local executor reports completion.

## Trigger

Provider write failure may return `localFallback`:

```json
{
  "kind": "lark_desktop_send",
  "provider": "lark",
  "actionId": "action-lark-target-chat",
  "idempotencyKey": "sha1-of-action-and-approved-payload",
  "label": "Send with local Feishu app",
  "bridgeRequired": true,
  "target": {
    "chatId": "oc_...",
    "userId": "ou_...",
    "chatType": "p2p",
    "displayName": "Hans"
  },
  "payload": {
    "text": "approved draft"
  }
}
```

Supported `kind` values:

- `lark_desktop_send`
- `wechat_desktop_send`

WeChat is allowed to return `wechat_desktop_send` while the managed provider API is paused, but only after the action is already approval-ready. Pending WeChat writes must still create or reuse an approval and must not enter local desktop automation.

## API

`POST /api/local-automation/runs`

Input:

```json
{
  "fallback": "<localFallback from connector action failure>"
}
```

Output without a local executor:

```json
{
  "status": "requires_local_bridge",
  "bridgeRequired": true
}
```

Output after executor completion:

```json
{
  "status": "completed",
  "providerResultId": "local-message-id"
}
```

`GET /api/local-automation/runs?status=&limit=` returns recent queued, running, completed, and failed runs for UI polling and operations review.

If a fallback includes `idempotencyKey`, the server must dedupe it before queueing. A completed local automation run records the provider result in the same external action ledger used by provider API writes. Repeating the same fallback returns the existing completed result and must not create a second queued run.

`POST /api/bridge/local-automation/heartbeat` is called by the local bridge worker after preflight and around each poll/claim/complete cycle:

```json
{
  "event": "poll",
  "runId": "local-rpa-...",
  "executor": "/path/to/local-rpa-executor.mjs",
  "preflight": {
    "status": "ready",
    "allowSend": true
  }
}
```

Bridge worker calls to heartbeat, queue claim, and completion must include the bridge device token when one is configured or paired:

```http
Authorization: Bearer <deviceToken or NERVA_BRIDGE_TOKEN>
```

If `NERVA_BRIDGE_TOKEN` is configured on the web/API side, unauthenticated bridge calls must return `401`. Local development may omit the token only when no bridge token has been paired or configured.

The local bridge worker can self-pair at startup when no token is already configured:

```sh
NERVA_BRIDGE_PAIRING_CODE="<one-time code>" \
NERVA_BRIDGE_DEVICE_NAME="Nerva development laptop" \
NERVA_BRIDGE_TOKEN_FILE="$HOME/.nerva/bridge-token" \
npm run bridge:local
```

After pairing, the worker uses the returned `deviceToken` for all bridge-only calls in that process. If `NERVA_BRIDGE_TOKEN_FILE` is set, the CLI worker writes the token to that file with `0600` permissions and reuses it on restart. For long-running production clients, the Electron/local app should persist that token in the OS keychain and pass it back as `NERVA_BRIDGE_TOKEN`; the token file is a CLI bridge convenience, not the final desktop storage mechanism.

If a persisted token returns `401` and `NERVA_BRIDGE_PAIRING_CODE` is available, the CLI worker should re-pair once, rewrite the token file, and retry the bridge call. This handles local dev server restarts and cloud-side token rotation without silently dropping queued work.

When the API server sets `NERVA_BRIDGE_PAIRING_CODE`, `/api/bridge/pair` must reject any different pairing code. Without that env var, local development accepts any non-empty pairing code.

`GET /api/bridge/status` exposes both executor readiness and worker liveness:

```json
{
  "capabilities": {
    "localAutomation": {
      "mode": "ready",
      "allowSend": true,
      "preflight": {
        "status": "ready"
      },
      "worker": {
        "online": true,
        "executor": "/path/to/local-rpa-executor.mjs",
        "allowSend": true,
        "lastSeenAt": "2026-06-16T00:00:00.000Z",
        "lastPollAt": "2026-06-16T00:00:00.000Z",
        "lastRunId": "local-rpa-...",
        "staleAfterMs": 10000
      },
      "queue": {
        "queuedCount": 0,
        "runningCount": 0,
        "completedCount": 1,
        "failedCount": 0
      }
    }
  }
}
```

The UI must not present local automation as fully operational when `mode` is `ready` but `worker.online` is false; that means the executor can run, but queued work will not be consumed until `npm run bridge:local` is running.

When `worker.online` is true, `/api/bridge/status` must prefer the worker-reported preflight over the web server's own environment. In the cloud deployment, the server cannot run the user's desktop executor; the local bridge host is the authority for Accessibility, desktop app availability, and `NERVA_LOCAL_RPA_ALLOW_SEND`.

## Executor Contract

The web server can hand off the fallback to a local executor by setting:

```sh
NERVA_LOCAL_RPA_COMMAND="path/to/executor"
```

The command receives the fallback JSON on stdin. For a real send, it should:

1. Open the target desktop app.
2. Locate the target conversation using the human-readable `target.displayName`.
3. Verify the active conversation visibly contains that target name before writing.
4. Paste the exact approved text once.
5. Verify the composer visibly contains the approved text before sending.
6. Send once.
7. Verify the composer no longer contains the approved text and the sent text is visible in the conversation.
8. Return JSON containing `providerResultId` or `messageId`.

If it cannot prove the message was sent, it must exit non-zero.

The bundled executor refuses to send when `target.displayName` is missing, generic, or id-like. Provider ids such as `oc_...`, `ou_...`, `wxid_...`, or raw hashes are not sufficient for desktop automation because they cannot safely identify a visible conversation in Lark/Feishu or WeChat.

The executor should not assume the AppleScript application name is the same as the Accessibility process name. It activates the app, reads the actual foreground process, and uses that process for UI verification. Target names and message text are pasted through the clipboard rather than typed with `keystroke`, so Chinese names and special characters are preserved.

Provider-specific targeting:

- Feishu/Lark uses the desktop app History menu only. If the human-readable target is not in that menu, the executor fails before touching the composer.
- WeChat uses the visible desktop search field and coordinate clicks because WeChat exposes too little useful Accessibility text. Coordinates are calculated from the active WeChat window bounds, not hard-coded screen pixels. WeChat completion must be `sent_visible_ocr`: after pressing send, the executor captures a screenshot and OCR must find the approved message text. A cleared composer is not proof of delivery for WeChat.
- For WebView-heavy desktop apps where a provider-specific visible confirmation has not been implemented, completion may be `sent_composer_cleared`, which means the approved text was pasted, Enter was pressed once, the composer no longer contains the text, and a screenshot was captured. The cloud must still treat any non-zero executor exit as failed.

Failures are also structured JSON, even though the process exits non-zero:

```json
{
  "status": "failed",
  "stage": "target",
  "error": "Could not verify target conversation: Hans"
}
```

Common stages are `disabled`, `app`, `accessibility`, `target`, `composer`, `send`, and `osascript`.

The bundled local executor is:

```sh
NERVA_LOCAL_RPA_COMMAND="node examples/nerva-inbox/web/scripts/local-rpa-executor.mjs"
```

It fails closed unless real desktop UI sending is explicitly enabled:

```sh
NERVA_LOCAL_RPA_ALLOW_SEND=1
```

Without `NERVA_LOCAL_RPA_ALLOW_SEND=1`, queued automation runs fail instead of pretending to send.

The executor also supports a no-send preflight:

```sh
node examples/nerva-inbox/web/scripts/local-rpa-executor.mjs --preflight
```

Preflight checks real local prerequisites without opening a target conversation or sending: `NERVA_LOCAL_RPA_ALLOW_SEND`, macOS Accessibility, Feishu/Lark desktop app availability, and WeChat desktop app availability. `GET /api/bridge/status` includes this preflight result under `capabilities.localAutomation.preflight`.

The local bridge worker runs this preflight before polling. If preflight is blocked, `npm run bridge:local` exits non-zero with structured JSON instead of accepting queued work it cannot execute. To check the local machine without starting the worker:

```sh
npm run bridge:local:preflight
```

When preflight is blocked, the worker must still send one authenticated heartbeat with `event: "preflight_failed"` and the blocked preflight payload before exiting. This lets the UI show the local machine reached the cloud bridge but is blocked by a specific local permission or send-enable gate.

The executor also supports a target-selection probe that never sends and does not require `NERVA_LOCAL_RPA_ALLOW_SEND=1`:

```sh
node examples/nerva-inbox/web/scripts/local-rpa-executor.mjs --prepare-only
```

`--prepare-only` still requires a real fallback JSON on stdin. It opens the app, selects the target conversation, captures the visible state, and returns:

```json
{
  "status": "prepared",
  "stage": "target_prepared",
  "screenshotPath": "/tmp/nerva-local-rpa-wechat-..."
}
```

It must return before pasting the approved message. Use this mode for WeChat and other coordinate-heavy skills when validating target selection would otherwise risk sending duplicate real messages.

## Audit

The backend writes:

- `local_automation_requested`
- `local_automation_completed`
- `local_automation_failed`

Exactly-once behavior is split across layers because desktop apps do not expose provider idempotency keys:

- The executor owns paste/send-once behavior inside the desktop UI.
- The backend owns action-level idempotency with `idempotencyKey` and refuses to queue the same completed fallback twice.
- The frontend keeps the primary send button disabled after a completed run.
