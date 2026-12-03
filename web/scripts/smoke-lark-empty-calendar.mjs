import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const baseUrl = process.env.NERVA_BASE_URL ?? "http://localhost:3100";
const tmp = await mkdtemp(join(tmpdir(), "nerva-empty-lark-calendar-"));
const larkCliPath = join(tmp, "lark-cli");

await writeFile(
  larkCliPath,
  `#!/usr/bin/env node
const args = process.argv.slice(2);
if (args.includes("--version")) {
  console.log("lark-cli empty calendar mock");
  process.exit(0);
}
if (args.includes("im") && args.includes("+messages-search")) {
  console.log(JSON.stringify({ messages: [{ id: "msg-1", text: "hello" }] }));
  process.exit(0);
}
if (args.includes("calendar") && args.includes("+agenda")) {
  console.log(JSON.stringify({ ok: true, identity: "user", data: [], meta: {} }));
  process.exit(0);
}
console.log(JSON.stringify({ ok: true, args }));
`,
  "utf8"
);
await chmod(larkCliPath, 0o755);

try {
  await request("/api/connectors/lark/connect", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ cliPath: larkCliPath })
  });
  const response = await fetch(`${baseUrl}/api/connectors/lark/sync`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ kind: "calendar", strict: true })
  });
  const body = await response.json().catch(() => undefined);
  assert(response.ok, `empty calendar strict sync should be ok, got ${response.status}: ${JSON.stringify(body)}`);
  assert(body.run?.status === "succeeded", `empty calendar run should succeed, got ${body.run?.status}`);
  assert(body.run?.itemCount === 0, `empty calendar run should return 0 items, got ${body.run?.itemCount}`);
  assert(body.workerOutput?.auditLog?.action === "connector_sync_empty", "empty calendar sync should create empty-sync audit");
} finally {
  await request("/api/connectors/lark/connect", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ cliPath: "lark-cli" })
  }).catch(() => undefined);
  await rm(tmp, { recursive: true, force: true });
}

async function request(path, init) {
  const response = await fetch(`${baseUrl}${path}`, init);
  const body = await response.json().catch(() => undefined);
  if (!response.ok) {
    throw new Error(`${path} returned ${response.status}: ${JSON.stringify(body)}`);
  }
  return body;
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
