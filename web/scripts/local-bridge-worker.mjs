#!/usr/bin/env node
import { spawn } from "node:child_process";
import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const baseUrl = process.env.NERVA_BRIDGE_BASE_URL || "http://localhost:3100";
let bridgeToken = process.env.NERVA_BRIDGE_TOKEN || "";
const bridgeTokenFile = process.env.NERVA_BRIDGE_TOKEN_FILE || "";
const once = process.argv.includes("--once");
const intervalMs = Number(process.env.NERVA_BRIDGE_POLL_MS || 2000);
const scriptDir = dirname(fileURLToPath(import.meta.url));
const executor = process.env.NERVA_LOCAL_RPA_EXECUTOR || join(scriptDir, "local-rpa-executor.mjs");

class ExecutorError extends Error {
  constructor(message, stdout, stderr, code) {
    super(message);
    this.name = "ExecutorError";
    this.stdout = stdout;
    this.stderr = stderr;
    this.code = code;
  }
}

await ensureBridgeToken();

const preflight = await runPreflight();
if (preflightBlocksPolling(preflight)) {
  await sendHeartbeat("preflight_failed");
  process.stdout.write(`${JSON.stringify({ status: "failed", stage: "preflight", error: "Local RPA preflight is blocked", preflight })}\n`);
  process.exit(1);
}

await sendHeartbeat("started");

do {
  const didWork = await pollOnce();
  if (once) break;
  if (!didWork) await sleep(intervalMs);
} while (true);

async function pollOnce() {
  await sendHeartbeat("poll");
  const allowSendParam = preflight?.allowSend === false ? "0" : "1";
  const runIdParam = process.env.NERVA_BRIDGE_RUN_ID ? `&runId=${encodeURIComponent(process.env.NERVA_BRIDGE_RUN_ID)}` : "";
  const response = await bridgeFetch(`${baseUrl}/api/bridge/local-automation/runs/next?allowSend=${allowSendParam}${runIdParam}`);
  if (response.status === 204) return false;
  if (!response.ok) throw new Error(`Failed to poll local automation queue: HTTP ${response.status}`);
  const run = await response.json();
  await sendHeartbeat("claimed", run.id);
  const result = await executeFallback(run.fallback, Boolean(run.prepareOnly));
  const completed = result.status === "prepared" && run.prepareOnly
    ? { status: "prepared", workerOutput: result }
    : result.status === "completed"
    ? { status: "completed", providerResultId: result.providerResultId || result.messageId, workerOutput: result }
    : { status: "failed", error: result.error || `Local RPA executor did not complete: ${result.status || "unknown"}`, workerOutput: result };
  const completeResponse = await bridgeFetch(`${baseUrl}/api/bridge/local-automation/runs/${run.id}/complete`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(completed)
  });
  if (!completeResponse.ok) throw new Error(`Failed to complete local automation run ${run.id}: HTTP ${completeResponse.status}`);
  const serverRun = await completeResponse.json();
  const accepted = serverRun.status === "completed";
  const prepared = serverRun.status === "prepared";
  await sendHeartbeat(accepted ? "completed" : prepared ? "prepared" : "failed", run.id);
  process.stdout.write(`${JSON.stringify({
    runId: run.id,
    ...completed,
    status: serverRun.status || completed.status,
    providerResultId: serverRun.providerResultId || completed.providerResultId,
    error: serverRun.error || completed.error,
    serverRun
  })}\n`);
  return true;
}

async function sendHeartbeat(event, runId) {
  await bridgeFetch(`${baseUrl}/api/bridge/local-automation/heartbeat`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ event, runId, executor, preflight })
  }).catch(() => null);
}

function bridgeHeaders(headers = {}) {
  return {
    ...headers,
    ...(bridgeToken ? { authorization: `Bearer ${bridgeToken}` } : {})
  };
}

function preflightBlocksPolling(preflight) {
  const checks = Array.isArray(preflight?.checks) ? preflight.checks : [];
  if (!checks.length) return preflight?.status !== "ready";
  return checks.some((check) => check?.status !== "ready" && check?.id !== "allow_send");
}

async function bridgeFetch(url, init = {}, didRetry = false) {
  const response = await fetch(url, {
    ...init,
    headers: bridgeHeaders(init.headers)
  });
  if (response.status !== 401 || didRetry) return response;
  const repaired = await repairBridgeToken();
  if (!repaired) return response;
  return bridgeFetch(url, init, true);
}

async function repairBridgeToken() {
  const pairingCode = process.env.NERVA_BRIDGE_PAIRING_CODE || "";
  if (!pairingCode) return false;
  bridgeToken = "";
  await pairBridgeWithCode(pairingCode);
  return Boolean(bridgeToken);
}

async function ensureBridgeToken() {
  if (bridgeToken) return;
  if (bridgeTokenFile) {
    bridgeToken = await readBridgeTokenFile(bridgeTokenFile);
    if (bridgeToken) return;
  }
  const pairingCode = process.env.NERVA_BRIDGE_PAIRING_CODE || "";
  if (!pairingCode) return;
  await pairBridgeWithCode(pairingCode);
}

async function pairBridgeWithCode(pairingCode) {
  const deviceName = process.env.NERVA_BRIDGE_DEVICE_NAME || `${process.env.USER || "local"}-nerva-bridge`;
  const response = await fetch(`${baseUrl}/api/bridge/pair`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ pairingCode, deviceName })
  });
  if (!response.ok) throw new Error(`Failed to pair local bridge: HTTP ${response.status}`);
  const result = await response.json();
  if (!result?.deviceToken) throw new Error("Bridge pairing response did not include a deviceToken");
  bridgeToken = result.deviceToken;
  if (bridgeTokenFile) await writeBridgeTokenFile(bridgeTokenFile, bridgeToken);
}

async function readBridgeTokenFile(path) {
  try {
    return (await readFile(path, "utf8")).trim();
  } catch {
    return "";
  }
}

async function writeBridgeTokenFile(path, token) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${token}\n`, { encoding: "utf8", mode: 0o600 });
  await chmod(path, 0o600).catch(() => undefined);
}

async function executeFallback(fallback, prepareOnly = false) {
  try {
    const output = await runExecutor(JSON.stringify(fallback), prepareOnly);
    return JSON.parse(output || "{}");
  } catch (error) {
    const structured = parseExecutorFailure(error);
    if (structured) return structured;
    return {
      status: "failed",
      error: error instanceof Error ? error.message : "Local RPA executor failed"
    };
  }
}

async function runPreflight() {
  try {
    const output = await runExecutorWithArgs("", ["--preflight"], Number(process.env.NERVA_LOCAL_RPA_PREFLIGHT_TIMEOUT_MS || 10_000));
    return JSON.parse(output || "{}");
  } catch (error) {
    const structured = parseExecutorFailure(error);
    if (structured) return structured;
    return {
      status: "failed",
      error: error instanceof Error ? error.message : "Local RPA preflight failed"
    };
  }
}

function runExecutor(stdin, prepareOnly = false) {
  return runExecutorWithArgs(stdin, prepareOnly ? ["--prepare-only"] : [], Number(process.env.NERVA_LOCAL_RPA_TIMEOUT_MS || 60_000));
}

function runExecutorWithArgs(stdin, args, timeoutMs) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [executor, ...args], {
      stdio: ["pipe", "pipe", "pipe"],
      env: process.env
    });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
      reject(new Error("Local RPA executor timed out"));
    }, timeoutMs);
    child.stdout.on("data", (chunk) => { stdout += String(chunk); });
    child.stderr.on("data", (chunk) => { stderr += String(chunk); });
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(stdout.trim());
      else reject(new ExecutorError((stderr || stdout || `Local RPA executor exited ${code}`).trim(), stdout, stderr, code));
    });
    child.stdin.end(stdin);
  });
}

function parseExecutorFailure(error) {
  const combined = [
    typeof error === "object" && error && "stdout" in error ? error.stdout : "",
    typeof error === "object" && error && "stderr" in error ? error.stderr : "",
    error instanceof Error ? error.message : ""
  ].filter(Boolean).join("\n");
  const match = combined.match(/\{"status":"failed"[\s\S]*?\}/);
  if (!match) return null;
  try {
    return JSON.parse(match[0]);
  } catch {
    return null;
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
