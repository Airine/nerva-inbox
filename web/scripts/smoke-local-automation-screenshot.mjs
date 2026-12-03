import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";

const baseUrl = process.env.NERVA_SMOKE_BASE_URL || "http://localhost:3100";
const png1x1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=",
  "base64"
);

const safeScreenshotPath = `/tmp/nerva-local-rpa-smoke-${Date.now()}.png`;
await writeFile(safeScreenshotPath, png1x1);

const fallback = {
  kind: "lark_desktop_send",
  provider: "lark",
  idempotencyKey: `screenshot-smoke-${Date.now()}`,
  reason: "Screenshot route smoke",
  label: "Send with local Feishu app",
  bridgeRequired: true,
  skill: "local_desktop_messaging",
  target: {
    chatType: "p2p",
    displayName: "Screenshot Smoke"
  },
  payload: {
    text: "screenshot route smoke"
  }
};

const run = await createPreparedRun(fallback, safeScreenshotPath);
const screenshotResponse = await fetch(`${baseUrl}/api/local-automation/runs/${encodeURIComponent(run.id)}/screenshot`);
assert.equal(screenshotResponse.status, 200, "local automation screenshot route should serve allowed local RPA evidence files");
assert.equal(screenshotResponse.headers.get("content-type"), "image/png", "local automation screenshot route should return image/png");
const image = Buffer.from(await screenshotResponse.arrayBuffer());
assert(image.length > 0, "local automation screenshot route should return image bytes");

const deniedRun = await createPreparedRun(
  { ...fallback, idempotencyKey: `screenshot-smoke-denied-${Date.now()}` },
  "/etc/passwd"
);
const deniedResponse = await fetch(`${baseUrl}/api/local-automation/runs/${encodeURIComponent(deniedRun.id)}/screenshot`);
assert.equal(deniedResponse.status, 404, "local automation screenshot route must not expose arbitrary filesystem paths");

console.log("local automation screenshot smoke passed");

async function createPreparedRun(targetFallback, screenshotPath) {
  const createResponse = await fetch(`${baseUrl}/api/local-automation/runs`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ fallback: targetFallback, queueOnly: true, prepareOnly: true })
  });
  const created = await createResponse.json().catch(() => ({}));
  assert.equal(createResponse.status, 202, created.error || "prepare-only screenshot smoke run should queue");
  const completeResponse = await fetch(`${baseUrl}/api/bridge/local-automation/runs/${encodeURIComponent(created.id)}/complete`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      status: "prepared",
      workerOutput: {
        status: "prepared",
        stage: "target_prepared",
        targetName: targetFallback.target.displayName,
        screenshotPath
      }
    })
  });
  const completed = await completeResponse.json().catch(() => ({}));
  assert.equal(completeResponse.status, 200, completed.error || "screenshot smoke run should complete");
  assert.equal(completed.status, "prepared", completed.error || "screenshot smoke run should be prepared");
  return completed;
}
