import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";

const baseUrl = process.env.NERVA_SMOKE_BASE_URL || "http://localhost:3100";
const packageJson = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
const workerSource = await readFile(new URL("./local-bridge-worker.mjs", import.meta.url), "utf8");

const worker = await runWorkerOnceWithoutSendPermission();
assert.equal(worker.code, 0, worker.stderr || "local bridge worker should still poll target-check work when real desktop sends are disabled");
assert.equal(worker.stdout.trim(), "", "local bridge worker should exit quietly when no eligible local automation run is queued");

assert.equal(packageJson.scripts["bridge:local"], "node scripts/local-bridge-worker.mjs", "package script should expose local bridge worker");
assert.equal(packageJson.scripts["smoke:local-bridge-worker"], "node scripts/smoke-local-bridge-worker.mjs", "package script should expose local bridge worker smoke");
assert(workerSource.includes("/api/bridge/local-automation/runs/next"), "worker should poll the bridge local automation queue");
assert(workerSource.includes("/complete"), "worker should complete bridge local automation runs");
assert(workerSource.includes("fileURLToPath(import.meta.url)"), "worker should resolve the local RPA executor relative to the worker file, not process cwd");
assert(!workerSource.includes("NERVA_LOCAL_RPA_DRY_RUN"), "worker must not support dry-run fake sends");
assert(workerSource.includes("check?.id !== \"allow_send\""), "worker preflight should allow target-check polling when only real sends are disabled");

console.log("local bridge worker smoke passed");

function runWorkerOnceWithoutSendPermission() {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ["scripts/local-bridge-worker.mjs", "--once"], {
      cwd: new URL("..", import.meta.url),
      stdio: ["ignore", "pipe", "pipe"],
      env: {
        ...process.env,
        NERVA_BRIDGE_BASE_URL: baseUrl,
        NERVA_LOCAL_RPA_ALLOW_SEND: "",
        NERVA_BRIDGE_RUN_ID: `smoke-empty-${Date.now()}`
      }
    });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
      reject(new Error("local bridge worker timed out"));
    }, 20_000);
    child.stdout.on("data", (chunk) => { stdout += String(chunk); });
    child.stderr.on("data", (chunk) => { stderr += String(chunk); });
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
  });
}
