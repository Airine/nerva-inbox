import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const baseUrl = process.env.NERVA_BASE_URL ?? "http://localhost:3100";

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function request(path, init) {
  const response = await fetch(`${baseUrl}${path}`, init);
  const body = await response.json().catch(() => undefined);
  if (!response.ok) {
    throw new Error(`${path} returned ${response.status}: ${JSON.stringify(body)}`);
  }
  return body;
}

async function waitForLarkAuthStatus(sessionId, expectedStatus, attempts = 30) {
  let latest;
  for (let i = 0; i < attempts; i += 1) {
    latest = await request("/api/connectors/lark/status");
    if (latest.authSession?.sessionId === sessionId && latest.authSession?.status === expectedStatus) {
      return latest;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`Timed out waiting for lark auth session ${sessionId} to become ${expectedStatus}; latest=${JSON.stringify(latest?.authSession)}`);
}

const originalStatus = await request("/api/connectors/lark/status").catch(() => undefined);
const originalConfig = originalStatus?.configSummary;
const tmp = await mkdtemp(join(tmpdir(), "nerva-lark-auth-flow-"));
const cliPath = join(tmp, "lark-cli");
const authLogPath = join(tmp, "lark-auth-complete.json");

await writeFile(cliPath, `#!/usr/bin/env node
const args = process.argv.slice(2);
const fs = require("node:fs");

if (args.includes("--version")) {
  console.log("lark-cli auth-flow mock 1.0.0");
  process.exit(0);
}

if (args.includes("auth") && args.includes("login") && args.includes("--no-wait")) {
  console.log(JSON.stringify({
    device_code: "device_calendar_write_mock",
    expires_in: 600,
    verification_url: "https://accounts.feishu.cn/oauth/v1/device/verify?user_code=CAL-WRITE"
  }));
  process.exit(0);
}

if (args.includes("auth") && args.includes("login") && args.includes("--device-code")) {
  setTimeout(() => {
    fs.writeFileSync(${JSON.stringify(authLogPath)}, JSON.stringify({ args }));
    console.log(JSON.stringify({ ok: true }));
    process.exit(0);
  }, 200);
  return;
}

if (args.includes("im") && args.includes("+messages-search")) {
  console.log(JSON.stringify({ messages: [] }));
  process.exit(0);
}

if (args.includes("calendar") && args.includes("+agenda")) {
  console.log(JSON.stringify({ events: [] }));
  process.exit(0);
}

if (args.includes("calendar") && (args.includes("+create") || args.includes("+update"))) {
  console.error(JSON.stringify({
    ok: false,
    error: {
      type: "missing_scope",
      message: "missing required scope(s): calendar:calendar.event:create calendar:calendar.event:update"
    }
  }));
  process.exit(1);
}

console.log(JSON.stringify({ ok: true, args }));
`, "utf8");
await chmod(cliPath, 0o755);

try {
  await request("/api/connectors/lark/connect", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ cliPath, profile: "", chatId: "" })
  });

  const status = await request("/api/connectors/lark/status");
  assert(status.status === "connected", `lark should remain connected while only write scope is missing, got ${status.status}`);
  assert(status.readiness?.im?.status === "ready", `lark IM read should be ready, got ${status.readiness?.im?.status}`);
  assert(status.readiness?.calendar?.status === "ready", `lark Calendar read should be ready, got ${status.readiness?.calendar?.status}`);
  assert(status.readiness?.calendarWrite?.status === "blocked", `lark Calendar write should be blocked, got ${status.readiness?.calendarWrite?.status}`);
  assert(status.readiness.calendarWrite.reason.includes("calendar:calendar.event:create"), "calendar write block should name the missing create scope");
  assert(status.readiness.calendarWrite.remediation.includes('Click "Authorize in Feishu" in Nerva'), "calendar write remediation should point to the frontend CTA first");
  assert(status.readiness.calendarWrite.remediation.includes("CLI fallback"), "calendar write remediation should keep CLI auth as a fallback");

  const authAction = status.readiness.calendarWrite.authAction;
  assert(authAction?.provider === "lark", "blocked calendar write should expose a Lark auth action");
  assert(authAction.endpoint === "/api/connectors/lark/auth", "blocked calendar write auth action should point at the Lark auth endpoint");
  assert(authAction.method === "POST", "blocked calendar write auth action should use POST");
  assert(authAction.scopeKind === "calendar_write", "blocked calendar write auth action should request calendar_write");
  assert(authAction.body?.scopeKind === "calendar_write", "blocked calendar write auth action body should request calendar_write");

  const auth = await request(authAction.endpoint, {
    method: authAction.method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(authAction.body)
  });
  assert(auth.verificationUrl === "https://accounts.feishu.cn/oauth/v1/device/verify?user_code=CAL-WRITE", "auth endpoint should return a browser verification URL");
  assert(auth.command.includes("auth login"), "auth endpoint should run lark-cli auth login");
  assert(auth.command.includes("calendar:calendar.event:read"), "auth endpoint should request calendar read together with write scopes");
  assert(auth.command.includes("calendar:calendar.event:create calendar:calendar.event:update"), "auth endpoint should request calendar write scopes");
  assert(auth.completionCommand.includes("--device-code device_calendar_write_mock"), "auth endpoint should start device-code completion");

  const pendingStatus = await request("/api/connectors/lark/status");
  assert(pendingStatus.authSession?.sessionId === auth.sessionId, "lark status should expose the pending auth session");
  assert(pendingStatus.authSession?.status === "pending", "lark status should show pending auth immediately after auth starts");
  assert(pendingStatus.authSession?.verificationUrl === auth.verificationUrl, "lark status should expose the verification URL for UI fallback links");

  const completedStatus = await waitForLarkAuthStatus(auth.sessionId, "completed");
  assert(completedStatus.authSession?.status === "completed", "lark status should update auth session after device-code completion");
  const authCompletion = JSON.parse(await readFile(authLogPath, "utf8"));
  assert(authCompletion.args.includes("--device-code") && authCompletion.args.includes("device_calendar_write_mock"), "mock lark-cli should receive the device-code completion call");

  const source = await readFile(new URL("../app/prototype-client.jsx", import.meta.url), "utf8");
  assert(source.includes("Calendar write permission is missing"), "Lark setup should explain the missing write scope in the main setup panel");
  assert(source.includes("Authorize in Feishu"), "Lark setup should expose a Feishu authorization CTA");
  assert(source.includes("larkTopAuthSession"), "Lark setup should surface the auth session status after the CTA starts");
  assert(source.includes("Open authorization page"), "Lark setup should expose the verification URL while auth is pending");

  console.log("lark auth flow smoke passed");
} finally {
  if (originalConfig?.cliPath) {
    await request("/api/connectors/lark/connect", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        cliPath: originalConfig.cliPath,
        profile: originalConfig.profile || "",
        chatId: originalConfig.chatId || ""
      })
    }).catch(() => undefined);
  }
  await rm(tmp, { recursive: true, force: true });
}
