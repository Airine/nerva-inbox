import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../app/prototype-client.jsx", import.meta.url), "utf8");
const serverStore = await readFile(new URL("../lib/server-store.ts", import.meta.url), "utf8");
const workerSource = await readFile(new URL("./local-bridge-worker.mjs", import.meta.url), "utf8");
const packageJson = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));

const baseUrl = process.env.NERVA_SMOKE_BASE_URL || "http://localhost:3100";
const response = await fetch(`${baseUrl}/api/bridge/status`);
assert.equal(response.status, 200, "bridge status endpoint should return 200");
const status = await response.json();

assert.equal(status.bridgeId, "local-bridge", "bridge status should identify the local bridge");
assert(status.capabilities?.localAutomation, "bridge status should expose local automation capability");
assert.equal(status.capabilities.localAutomation.providers.lark, true, "bridge status should advertise Lark local automation");
assert.equal(status.capabilities.localAutomation.providers.wechat, true, "bridge status should advertise WeChat local automation");
assert.equal(typeof status.capabilities.localAutomation.allowSend, "boolean", "bridge status should expose real-send allowance");
assert.match(status.capabilities.localAutomation.mode, /^(not_configured|disabled|ready)$/, "bridge status should expose a stable local automation mode");
assert(serverStore.includes("localAutomationTargetCheckReady"), "bridge status should distinguish target-check readiness from real-send allowance");
assert(serverStore.includes('check.id !== "allow_send"'), "bridge status should not disable target-check mode just because real sends are disabled");
assert(!("dryRun" in status.capabilities.localAutomation), "bridge status must not advertise dry-run sends");
assert.equal(typeof status.capabilities.localAutomation.worker?.online, "boolean", "bridge status should expose local worker heartbeat state");
assert.equal(typeof status.capabilities.localAutomation.queue?.queuedCount, "number", "bridge status should expose local automation queue counts");
assert.equal(typeof status.capabilities.localAutomation.queue?.preparedCount, "number", "bridge status should expose prepared target-check counts");

assert.equal(packageJson.scripts["smoke:bridge-status"], "node scripts/smoke-bridge-status.mjs", "package script should expose bridge status smoke");
assert(source.includes("fetch(\"/api/bridge/status\")"), "frontend should load local bridge status from /api/bridge/status");
assert(source.includes("bridgeStatus"), "frontend should keep bridge status in state");
assert(source.includes("localAutomationMode"), "frontend should derive local automation mode from bridge status");
assert(source.includes("localAutomationWorker"), "frontend should display local worker online/offline state");
assert(serverStore.includes("workerPreflight"), "bridge status should prefer worker-reported preflight when the worker is online");
assert(serverStore.includes("preparedCount"), "bridge status queue summary should include prepared target-check runs");
assert(serverStore.includes("verifyBridgeRequest"), "bridge worker endpoints should verify bridge tokens");
assert(serverStore.includes("expectedPairingCode"), "bridge pairing should honor the configured pairing code");
assert(workerSource.includes("NERVA_BRIDGE_TOKEN"), "local bridge worker should send the configured bridge token");
assert(workerSource.includes("NERVA_BRIDGE_PAIRING_CODE"), "local bridge worker should self-pair when a pairing code is provided");
assert(workerSource.includes("NERVA_BRIDGE_TOKEN_FILE"), "local bridge worker should persist paired tokens when a token file is configured");
assert(workerSource.includes("repairBridgeToken"), "local bridge worker should re-pair once when a persisted token is rejected");
assert(workerSource.includes("preflight_failed"), "local bridge worker should report blocked preflight before exiting");
assert(workerSource.includes("preflightBlocksPolling"), "local bridge worker should distinguish blocked polling from real-send disabled");
assert(!workerSource.includes('if (preflight.status !== "ready") {'), "local bridge worker should not exit just because real sends are disabled");
assert(workerSource.includes("preflight })"), "local bridge worker should include preflight in heartbeat payload");

console.log("bridge status smoke passed");
