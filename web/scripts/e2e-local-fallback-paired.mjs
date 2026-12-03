#!/usr/bin/env node
import assert from "node:assert/strict";
import { spawn } from "node:child_process";

const baseUrl = process.env.NERVA_E2E_BASE_URL || process.env.NERVA_SMOKE_BASE_URL || "http://localhost:3100";
const realSend = process.env.NERVA_E2E_REAL_SEND === "1";
const larkTarget = process.env.NERVA_E2E_LARK_TARGET_NAME || process.env.NERVA_E2E_TARGET_NAME || "";
const wechatTarget = process.env.NERVA_E2E_WECHAT_TARGET_NAME || "";
const larkText = process.env.NERVA_E2E_LARK_TEXT || "";
const wechatText = process.env.NERVA_E2E_WECHAT_TEXT || "";
const larkConfirm = process.env.NERVA_E2E_LARK_CONFIRM_TARGET || "";
const wechatConfirm = process.env.NERVA_E2E_WECHAT_CONFIRM_TARGET || "";

assert(larkTarget.trim(), "NERVA_E2E_LARK_TARGET_NAME is required");
assert(wechatTarget.trim(), "NERVA_E2E_WECHAT_TARGET_NAME is required");

if (realSend) {
  assert.equal(process.env.NERVA_LOCAL_RPA_ALLOW_SEND, "1", "Real paired E2E requires NERVA_LOCAL_RPA_ALLOW_SEND=1");
  assert(larkText.trim(), "NERVA_E2E_LARK_TEXT is required for real paired sends");
  assert(wechatText.trim(), "NERVA_E2E_WECHAT_TEXT is required for real paired sends");
  assert.equal(larkConfirm.trim(), larkTarget.trim(), "NERVA_E2E_LARK_CONFIRM_TARGET must exactly match NERVA_E2E_LARK_TARGET_NAME");
  assert.equal(wechatConfirm.trim(), wechatTarget.trim(), "NERVA_E2E_WECHAT_CONFIRM_TARGET must exactly match NERVA_E2E_WECHAT_TARGET_NAME");
}

await assertServerReachable();

const lark = await runSingleProvider({
  provider: "lark",
  targetName: larkTarget,
  text: realSend ? larkText : "",
  confirmTarget: realSend ? larkConfirm : ""
});
const wechat = await runSingleProvider({
  provider: "wechat",
  targetName: wechatTarget,
  text: realSend ? wechatText : "",
  confirmTarget: realSend ? wechatConfirm : ""
});

assert.equal(lark.ok, true, "paired Lark local fallback E2E should pass");
assert.equal(wechat.ok, true, "paired WeChat local fallback E2E should pass");
if (realSend) {
  assert(lark.providerResultId, "paired Lark real send should return providerResultId");
  assert(wechat.providerResultId, "paired WeChat real send should return providerResultId");
}

process.stdout.write(`${JSON.stringify({
  ok: true,
  mode: realSend ? "real_send" : "target_check",
  lark,
  wechat
}, null, 2)}\n`);

async function assertServerReachable() {
  const response = await fetch(`${baseUrl}/api/bridge/status`).catch((error) => {
    throw new Error(`Nerva API is not reachable at ${baseUrl}: ${error.message}`);
  });
  assert.equal(response.status, 200, "Nerva API must be running before paired local fallback E2E");
}

async function runSingleProvider({ provider, targetName, text, confirmTarget }) {
  const env = {
    ...process.env,
    NERVA_E2E_PROVIDER: provider,
    NERVA_E2E_TARGET_NAME: targetName,
    NERVA_E2E_BASE_URL: baseUrl
  };
  if (realSend) {
    env.NERVA_E2E_REAL_SEND = "1";
    env.NERVA_E2E_TEXT = text;
    env.NERVA_E2E_CONFIRM_TARGET = confirmTarget;
  } else {
    delete env.NERVA_E2E_REAL_SEND;
    delete env.NERVA_E2E_TEXT;
    delete env.NERVA_E2E_CONFIRM_TARGET;
  }
  const child = await runNodeScript("scripts/e2e-local-fallback.mjs", env);
  assert.equal(child.code, 0, child.stderr || child.stdout || `${provider} local fallback E2E failed`);
  return parseLastJson(child.stdout);
}

function runNodeScript(script, env) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [script], {
      cwd: new URL("..", import.meta.url),
      env,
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

function parseLastJson(output) {
  const text = String(output || "").trim();
  const start = text.lastIndexOf("\n{");
  const jsonText = start >= 0 ? text.slice(start + 1) : text;
  return JSON.parse(jsonText);
}
