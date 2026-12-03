# WeChat Connector Spec

## Setup
- Provider id: `wechat`.
- Setup payload: `setupType: "wechat_qrcode"`.
- Credentials live in encrypted cloud connector config.
- Login flow requests a ChuAPI/WTAPI QR code, polls login status, and stores session metadata only after scan confirmation.
- ChuAPI QR request contract:
  - `POST /finder/v2/api/login/getLoginQrCode`
  - Header: `X-finder-TOKEN`
  - Body: `appId`, `regionId`, `proxyIp`, `type`

## Sync
- Worker task: `SyncWechat`.
- Input: `connectorAccountId`, current sync cursor.
- Output: `sourceItem`, `normalizedInboxItem`, `auditLog`, `cursor`, `error`.
- Direct and group messages normalize to message source items.
- Duplicate provider message ids are ignored.

## Writes
- Supported write: text message send.
- Every WeChat write requires approval before execution, including low-risk content.
- Audit policy decision before approval creation; audit external write before provider send.
- ChuAPI text send contract:
  - `POST /finder/v2/api/message/postText`
  - Header: `X-finder-TOKEN`
  - Body: `appId`, `toWxid`, `content`, optional `ats`

## Failures
- QR expired, disconnected session, provider error, duplicate message.
- Disconnected session sets connector status to `error` with `lastError`.

## Fixtures
- Source event: `../fixtures/wechat-message.json`.
- Write result: `../fixtures/wechat-send-result.json`.

## Implementation Status
- Done: setup/status/test API contract, honest QR setup state, fixture-backed message sync, duplicate-safe domain sync, approval-gated send, blocked audit, write-before audit, write-after audit, ChuAPI request builders for QR and text send.
- Not done: real ChuAPI HTTP client execution, encrypted token/session persistence, QR polling against provider, disconnected-session recovery, provider message polling, provider error mapping, production retry/backoff.
- UI rule: do not show fake scannable QR codes. Until the real ChuAPI login request succeeds, show `not_requested` / provider-not-connected state.
