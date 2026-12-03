# Realtime Channels

The cloud backend publishes these events over websocket or SSE.

| Channel | Payload | Purpose |
| --- | --- | --- |
| `agent_run.updated` | `AgentRun` plus latest `AgentRunStep` | Stream local Codex bridge progress into the UI. |
| `inbox_item.created` | `InboxItem` | Notify the Priority Inbox when connector sync surfaces a new item. |
| `approval.created` | `Approval` | Notify the UI when a medium/high-risk action needs review. |
| `audit_log.created` | `AuditLog` | Keep Activity Log live and transparent. |

Bridge transport:

- Local bridge opens an outbound websocket to the cloud backend.
- Cloud sends `start_codex_run`, `cancel_codex_run`, and `resume_codex_run` commands.
- Bridge replies with `agent_run.updated` events using the parsed Codex runtime events from `pkg/nerva`.
