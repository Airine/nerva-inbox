# Local Bridge

The bridge runs on the user's machine and is responsible for Codex execution.

V1 adapter priority:

1. Use `@openai/codex-sdk@0.137.0` when the app-server/SDK path is available.
2. Fall back to `codex exec --json` and parse JSONL events.

The Go implementation in `pkg/nerva` already provides:

- `RuntimeAdapter`
- `CodexExecRuntime`
- `ParseCodexExecJSONL`
- event types for `agent_run.updated`

Production bridge loop:

1. Pair with `POST /api/bridge/pair` using a one-time code.
2. Store only `bridgeId` and `deviceToken` locally.
3. Connect outbound to the cloud realtime endpoint.
4. Receive `start_codex_run`.
5. Execute Codex in the configured workspace.
6. Stream parsed events back to cloud.
7. Never store OAuth connector tokens locally.

Connector CLI adapters:

- Feishu/Lark can be driven through `lark-cli` for IM and Calendar operations when the bridge host has an authenticated CLI profile.
- The cloud API still owns policy, approvals, and audit logs before any bridge-executed external write.
- WeChat via ChuAPI/WTAPI and generic Email may run as cloud workers unless their credentials are explicitly configured on a local bridge.
