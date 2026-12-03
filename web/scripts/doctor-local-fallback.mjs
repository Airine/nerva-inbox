#!/usr/bin/env node
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const baseUrl = process.env.NERVA_DOCTOR_BASE_URL || process.env.NERVA_E2E_BASE_URL || "http://localhost:3100";
const expectWorkerOnline = process.env.NERVA_DOCTOR_EXPECT_WORKER_ONLINE === "1";
const expectRealSendEnabled = process.env.NERVA_DOCTOR_EXPECT_REAL_SEND_ENABLED === "1";

const packageJson = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));

const [bridgeStatus, preflight, tesseractLanguages] = await Promise.all([
  fetchJson(`${baseUrl}/api/bridge/status`, "Nerva bridge status API"),
  runLocalRpaPreflight(),
  listTesseractLanguages()
]);

assert.equal(packageJson.scripts["bridge:local"], "node scripts/local-bridge-worker.mjs", "bridge:local script must start the local bridge worker");
assert.equal(packageJson.scripts["bridge:local:preflight"], "node scripts/local-rpa-executor.mjs --preflight", "bridge preflight script must use the real local RPA executor");
assert.equal(packageJson.scripts["doctor:local-fallback"], "node scripts/doctor-local-fallback.mjs", "package scripts should expose local fallback doctor");
assert.equal(packageJson.scripts["e2e:lark-target-check"], "NERVA_E2E_PROVIDER=lark node scripts/e2e-local-fallback.mjs", "package scripts should expose Lark target-check");
assert.equal(packageJson.scripts["e2e:wechat-target-check"], "NERVA_E2E_PROVIDER=wechat node scripts/e2e-local-fallback.mjs", "package scripts should expose WeChat target-check");

assert(preflight.accessibility?.enabled, "macOS Accessibility must be enabled for local desktop fallback");
assert(preflight.providers?.lark?.appAvailable, "Feishu/Lark desktop app must be installed and launchable");
assert(preflight.providers?.wechat?.appAvailable, "WeChat desktop app must be installed and launchable");
assert(preflight.providers?.wechat?.ocrAvailable, "Tesseract OCR must be installed for visible send confirmation");
assert(preflight.providers?.wechat?.cjkOcrAvailable, "Chinese/CJK OCR language data must be installed for Chinese Feishu/WeChat messages");
assert(tesseractLanguages.includes("chi_sim"), "Tesseract chi_sim language must be installed");

const localAutomation = bridgeStatus.capabilities?.localAutomation;
assert(localAutomation, "bridge status must expose local automation capability");
assert.equal(localAutomation.providers?.lark, true, "bridge must advertise Lark local automation");
assert.equal(localAutomation.providers?.wechat, true, "bridge must advertise WeChat local automation");
assert.match(localAutomation.mode, /^(ready|disabled|not_configured)$/, "bridge local automation mode must be stable");

if (expectWorkerOnline) {
  assert.equal(localAutomation.worker?.online, true, "local bridge worker is expected to be online");
}
if (expectRealSendEnabled) {
  assert.equal(preflight.allowSend, true, "real desktop sends are expected to be enabled");
  assert.equal(localAutomation.allowSend, true, "bridge status should report real desktop sends enabled");
} else {
  assert.equal(preflight.allowSend, false, "real desktop sends should stay disabled unless explicitly enabled");
}

process.stdout.write(`${JSON.stringify({
  ok: true,
  baseUrl,
  targetCheckReady: preflight.checks?.every((check) => check.status === "ready" || check.id === "allow_send") ?? false,
  realSendEnabled: Boolean(preflight.allowSend),
  workerOnline: Boolean(localAutomation.worker?.online),
  queue: localAutomation.queue,
  providers: {
    lark: {
      appName: preflight.providers.lark.appName
    },
    wechat: {
      appName: preflight.providers.wechat.appName,
      ocrLanguages: preflight.providers.wechat.ocrLanguages,
      cjkOcrAvailable: preflight.providers.wechat.cjkOcrAvailable
    }
  },
  nextRealSendStep: preflight.allowSend
    ? "Run e2e-local-fallback with NERVA_E2E_REAL_SEND=1, explicit text, and matching confirmation target."
    : "Set NERVA_LOCAL_RPA_ALLOW_SEND=1 only after explicitly approving the real send target and text."
}, null, 2)}\n`);

async function fetchJson(url, label) {
  const response = await fetch(url).catch((error) => {
    throw new Error(`${label} is not reachable at ${url}: ${error.message}`);
  });
  assert.equal(response.status, 200, `${label} should return HTTP 200`);
  return response.json();
}

async function runLocalRpaPreflight() {
  const { stdout } = await execFileAsync(process.execPath, ["scripts/local-rpa-executor.mjs", "--preflight"], {
    cwd: new URL("..", import.meta.url),
    timeout: 15_000,
    maxBuffer: 1024 * 1024,
    env: { ...process.env, NERVA_LOCAL_RPA_ALLOW_SEND: process.env.NERVA_LOCAL_RPA_ALLOW_SEND || "" }
  });
  return JSON.parse(stdout);
}

async function listTesseractLanguages() {
  const { stdout, stderr } = await execFileAsync("tesseract", ["--list-langs"], {
    timeout: 10_000,
    maxBuffer: 1024 * 1024
  });
  return `${stdout}\n${stderr}`
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("List of available languages"));
}
