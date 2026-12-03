#!/usr/bin/env node
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";

const baseUrl = process.env.NERVA_E2E_BASE_URL || process.env.NERVA_SMOKE_BASE_URL || "http://localhost:3100";
const provider = process.env.NERVA_E2E_PROVIDER || "lark";
const targetName = process.env.NERVA_E2E_TARGET_NAME || "";
const realSend = process.env.NERVA_E2E_REAL_SEND === "1";
const explicitText = process.env.NERVA_E2E_TEXT || "";
const confirmTarget = process.env.NERVA_E2E_CONFIRM_TARGET || "";
const text = explicitText || `Nerva local fallback target check ${new Date().toISOString()}`;
const finalStatusTimeoutMs = Number(process.env.NERVA_E2E_RUN_TIMEOUT_MS || 90_000);

if (!["lark", "wechat"].includes(provider)) {
  throw new Error("NERVA_E2E_PROVIDER must be lark or wechat");
}
if (!targetName.trim()) {
  throw new Error("NERVA_E2E_TARGET_NAME is required. Use a human-readable Feishu/Lark or WeChat conversation name.");
}
if (realSend && process.env.NERVA_LOCAL_RPA_ALLOW_SEND !== "1") {
  throw new Error("Real E2E send requires both NERVA_E2E_REAL_SEND=1 and NERVA_LOCAL_RPA_ALLOW_SEND=1.");
}
if (realSend && !explicitText.trim()) {
  throw new Error("NERVA_E2E_TEXT is required for real-send E2E. Refusing to send generated/default text.");
}
if (realSend && confirmTarget.trim() !== targetName.trim()) {
  throw new Error("NERVA_E2E_CONFIRM_TARGET must exactly match NERVA_E2E_TARGET_NAME for real-send E2E.");
}

const fallback = {
  kind: provider === "wechat" ? "wechat_desktop_send" : "lark_desktop_send",
  provider,
  actionId: provider === "wechat" ? "action-wechat-approved" : "action-lark-target-chat",
  idempotencyKey: `e2e-local-${provider}-${Date.now()}`,
  reason: "E2E verification for local bridge desktop fallback",
  label: provider === "wechat" ? "Send with local WeChat app" : "Send with local Feishu app",
  bridgeRequired: true,
  skill: "local_desktop_messaging",
  target: {
    displayName: targetName,
    chatType: provider === "lark" ? process.env.NERVA_E2E_CHAT_TYPE || "p2p" : undefined
  },
  payload: { text },
  instructions: realSend
    ? ["Open the local messaging app", "Select the target conversation", "Paste the approved message", "Send once", "Capture visible confirmation"]
    : ["Open the local messaging app", "Select the target conversation", "Capture visible target confirmation", "Do not paste or send"]
};

await assertServerReachable();

const targetCheckFallback = {
  ...fallback,
  idempotencyKey: `${fallback.idempotencyKey}:target-check`,
  instructions: ["Open the local messaging app", "Select the target conversation", "Capture visible target confirmation", "Do not paste or send"]
};
const targetCheckRun = await queueAndRunLocalAutomation(
  { fallback: targetCheckFallback, queueOnly: true, prepareOnly:true },
  "target-check"
);
assert.equal(targetCheckRun.workerOutput?.targetName, targetName.trim(), "target-check E2E run should include matching target-name evidence");
assert.equal(targetCheckRun.status, "prepared", targetCheckRun.error || "target-check E2E run should prepare the target");
assert.equal(targetCheckRun.providerResultId, undefined, "target-check E2E run must not create a provider result id");
assert.equal(targetCheckRun.workerOutput?.stage, "target_prepared", "target-check E2E run should report target_prepared");
assert(targetCheckRun.workerOutput?.screenshotPath, "target-check E2E run should include screenshot evidence");

let sendRun;
if (realSend) {
  const sendFallback = {
    ...fallback,
    idempotencyKey: `${fallback.idempotencyKey}:send`
  };
  sendRun = await queueAndRunLocalAutomation(
    { fallback: sendFallback, queueOnly: true, targetCheckRunId: targetCheckRun.id, reviewConfirmed: true },
    "send"
  );
  assert.equal(sendRun.workerOutput?.targetName, targetName.trim(), "real-send E2E run should include matching target-name evidence");
  assert.equal(sendRun.status, "completed", sendRun.error || "real-send E2E run should complete");
  assert(sendRun.providerResultId, "real-send E2E run should include providerResultId");
  assert(sendRun.workerOutput?.screenshotPath, "real-send E2E run should include screenshot evidence");
}

process.stdout.write(`${JSON.stringify({
  ok: true,
  mode: realSend ? "real_send" : "target_check",
  provider,
  targetName,
  verifiedTargetName: (sendRun ?? targetCheckRun).workerOutput?.targetName,
  targetCheckRunId: targetCheckRun.id,
  sendRunId: sendRun?.id,
  runId: (sendRun ?? targetCheckRun).id,
  status: (sendRun ?? targetCheckRun).status,
  providerResultId: sendRun?.providerResultId,
  screenshotPath: (sendRun ?? targetCheckRun).workerOutput?.screenshotPath
}, null, 2)}\n`);

async function assertServerReachable() {
  const response = await fetch(`${baseUrl}/api/bridge/status`).catch((error) => {
    throw new Error(`Nerva API is not reachable at ${baseUrl}: ${error.message}`);
  });
  assert.equal(response.status, 200, "Nerva API must be running before local fallback E2E");
}

async function queueAndRunLocalAutomation(requestPayload, label) {
  const createResponse = await fetch(`${baseUrl}/api/local-automation/runs`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(requestPayload)
  });
  const created = await createResponse.json().catch(() => ({}));
  assert.equal(createResponse.status, 202, created.error || `${label} local automation run should queue for bridge`);
  assert(created.id, `${label} queued local automation run should include an id`);
  assert.equal(created.status, "queued_for_bridge", `${label} queued local automation run should wait for bridge`);

  const bridge = await runBridgeOnce(created.id);
  assert.equal(bridge.code, 0, bridge.stderr || bridge.stdout || `${label} bridge worker should complete one polling pass or let an already-running bridge claim it`);

  return waitForFinalRun(created.id, label);
}

async function waitForFinalRun(runId, label) {
  const startedAt = Date.now();
  let lastRun = null;
  while (Date.now() - startedAt < finalStatusTimeoutMs) {
    const runResponse = await fetch(`${baseUrl}/api/local-automation/runs/${encodeURIComponent(runId)}`);
    assert.equal(runResponse.status, 200, `${label} local automation run should be readable after bridge execution`);
    lastRun = await runResponse.json();
    if (["prepared", "completed", "failed"].includes(lastRun.status)) return lastRun;
    await sleep(750);
  }
  throw new Error(`${label} local automation run did not reach a final state within ${finalStatusTimeoutMs}ms: ${JSON.stringify(lastRun)}`);
}

async function runBridgeOnce(runId) {
  const packageJson = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
  const bridgeCommand = packageJson.scripts["bridge:local"];
  assert.equal(bridgeCommand, "node scripts/local-bridge-worker.mjs", "bridge:local script should run the local bridge worker");
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ["scripts/local-bridge-worker.mjs", "--once"], {
      cwd: new URL("..", import.meta.url),
      env: { ...process.env, NERVA_BRIDGE_RUN_ID: runId },
      stdio: ["ignore", "pipe", "pipe"]
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => { stdout += String(chunk); });
    child.stderr.on("data", (chunk) => { stderr += String(chunk); });
    child.on("close", (code) => resolve({ code, stdout, stderr }));
    child.on("error", (error) => resolve({ code: 1, stdout, stderr: error.message }));
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
