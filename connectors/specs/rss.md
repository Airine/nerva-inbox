# RSS Connector Spec

## Setup
- Provider id: `rss`.
- Setup payload: `setupType: "feed_config"`.
- Config stores feed URLs and optional labels in encrypted cloud connector config.

## Sync
- Worker task: `PollRSS`.
- Input: optional `connectorAccountId`; poll all active feeds when omitted.
- Deduplicate by GUID, then link.
- Output: `sourceItem`, `normalizedInboxItem`, `auditLog`, `cursor`, `error`.
- Inbox group is read-later unless policy escalates by source/topic.

## Writes
- RSS is read-only.
- Any external write attempt is blocked by policy.

## Failures
- Invalid feed URL, fetch timeout, malformed feed XML/JSON, duplicate item.

## Fixtures
- Source event: `../fixtures/rss-item.json`.
