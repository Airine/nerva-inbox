import assert from "node:assert/strict";
import { cp, mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { execFile, spawn } from "node:child_process";
import { createServer } from "node:net";
import { randomBytes } from "node:crypto";

const root = fileURLToPath(new URL("../", import.meta.url));
const exec = promisify(execFile);
const directory = await mkdtemp(path.join(tmpdir(), "nerva-http-test-"));
async function freePort() {
  const server = createServer();
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}
const databasePort = await freePort();
const httpPort = await freePort();
const baseURL = `http://127.0.0.1:${httpPort}`;
const token = randomBytes(32).toString("hex");
const inboundSecret = randomBytes(32).toString("hex");
let databaseStarted = false;
let child;
let output = "";
async function stopServer() {
  if (!child || child.exitCode !== null) return;
  const active = child;
  const exited = new Promise(resolve => active.once("exit", resolve));
  active.kill("SIGTERM");
  const timer = setTimeout(() => active.kill("SIGKILL"), 8000);
  await exited;
  clearTimeout(timer);
}
async function startServer() {
  const env = Object.fromEntries(["PATH", "TMPDIR", "LANG", "LC_ALL", "SYSTEMROOT"].filter(key => process.env[key]).map(key => [key, process.env[key]]));
  Object.assign(env, { NODE_ENV: "production", HOSTNAME: "127.0.0.1", PORT: String(httpPort),
    HOME: directory, XDG_CONFIG_HOME: path.join(directory, "config"), CODEX_HOME: path.join(directory, ".codex"),
    DATABASE_URL: `postgres://nerva_test@127.0.0.1:${databasePort}/postgres`,
    NERVA_ACCESS_TOKEN: token, NERVA_STATE_ENCRYPTION_KEY: "ab".repeat(32),
    NERVA_ALLOW_EXTERNAL_WRITES: "false", NERVA_EMAIL_INBOUND_SECRET: inboundSecret,
    NERVA_EMAIL_FORWARDING_DOMAIN: "inbox.example.test", NERVA_LOCALFS_ROOT: path.join(directory, "artifacts") });
  child = spawn(process.execPath, [path.join(root, ".next/standalone/server.js")], { cwd: directory, env, stdio: ["ignore", "pipe", "pipe"] });
  child.stdout.on("data", chunk => { output = (output + chunk).slice(-20000); });
  child.stderr.on("data", chunk => { output = (output + chunk).slice(-20000); });
  for (let attempts = 0; attempts < 150; attempts++) {
    if (child.exitCode !== null) throw new Error(`Server exited: ${output}`);
    try { if ((await fetch(`${baseURL}/api/health`)).ok) return; } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error(`Production server did not become ready: ${output}`);
}
async function request(endpoint, { method = "GET", body, authenticated = true, headers = {}, status = 200 } = {}) {
  const response = await fetch(`${baseURL}${endpoint}`, { method,
    headers: { ...(authenticated ? { "x-nerva-token": token } : {}), ...(body !== undefined ? { "content-type": "application/json" } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body), redirect: "error" });
  const data = await response.json().catch(() => undefined);
  assert.equal(response.status, status, `${endpoint}: ${JSON.stringify(data)}\n${output}`);
  assert.equal(response.headers.get("cache-control"), "no-store");
  return data;
}

try {
  await readFile(path.join(root, ".next/standalone/server.js"));
  await mkdir(path.join(root, ".next/standalone/.next/static"), { recursive: true });
  await cp(path.join(root, ".next/static"), path.join(root, ".next/standalone/.next/static"), { recursive: true });
  await exec("initdb", ["-D", path.join(directory, "data"), "--auth=trust", "--username=nerva_test", "--no-locale"], { timeout: 30000 });
  await exec("pg_ctl", ["-D", path.join(directory, "data"), "-l", path.join(directory, "postgres.log"), "-o", `-h 127.0.0.1 -p ${databasePort} -k ${directory}`, "-w", "start"], { timeout: 30000 });
  databaseStarted = true;
  await startServer();
  await request("/api/inbox", { authenticated: false, status: 401 });
  await request(`/api/inbox?token=${token}`, { authenticated: false, status: 401 });
  await request("/api/bridge/local-automation/runs/next", { authenticated: false, status: 401 });
  assert.deepEqual(await request("/api/inbox"), []);
  assert.deepEqual(await request("/api/tasks"), []);
  assert.deepEqual(await request("/api/activity"), []);
  await request("/api/connectors");
  await request("/api/memory");
  const setup = await request("/api/connectors/email/forwarding-address", { method: "POST", body: { sourceAddress: "owner@example.test" } });
  const input = { to: setup.forwardingAlias, from: "colleague@example.test", subject: "Please confirm the launch plan", text: "Review the rollout steps and reply in the source mailbox.", messageId: "<http-test-1@example.test>" };
  await request("/api/email/inbound", { method: "POST", authenticated: false, body: input, status: 401 });
  const rawMime = Buffer.from(`Message-ID: ${input.messageId}\r\nTo: ${input.to}\r\nFrom: ${input.from}\r\nSubject: ${input.subject}\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n${input.text}`);
  const receipt = await request("/api/email/inbound/cloudflare", { method: "POST", authenticated: false, headers: { "x-nerva-email-signature": inboundSecret }, body: {
    provider: "cloudflare_email_routing", envelope: { from: input.from, to: input.to }, rawMimeBase64: rawMime.toString("base64"), rawSize: rawMime.length
  } });
  assert.equal(receipt.ok, true);
  assert.equal(receipt.normalizedInboxItem, undefined);
  const itemId = receipt.inboxItemId;
  const detail = await request(`/api/inbox/${itemId}`);
  assert.equal(detail.subject, input.subject);
  assert.deepEqual(detail.approvals, []);
  assert.equal((await request("/api/inbox")).length, 1);
  await request(`/api/inbox/${itemId}/snooze`, { method: "POST", body: { until: new Date(Date.now() + 1200).toISOString() } });
  assert.deepEqual(await request("/api/inbox"), []);
  await new Promise(resolve => setTimeout(resolve, 1250));
  assert.equal((await request("/api/inbox")).length, 1);
  const task = await request("/api/tasks", { method: "POST", body: { inboxItemId: itemId } });
  assert.equal((await request("/api/tasks", { method: "POST", body: { inboxItemId: itemId } })).id, task.id);
  await request(`/api/tasks/${task.id}`, { method: "PATCH", body: { status: "done" } });
  await request(`/api/tasks/${task.id}`, { method: "PATCH", body: { status: "invalid" }, status: 400 });
  assert.deepEqual(await request("/api/inbox"), []);
  assert.equal((await request(`/api/inbox/${itemId}`)).subject, input.subject);
  await request(`/api/inbox/${itemId}/restore`, { method: "POST" });
  await request(`/api/inbox/${itemId}/archive`, { method: "POST", status: 204 });
  await stopServer();
  await startServer();
  assert.deepEqual(await request("/api/inbox"), []);
  await request(`/api/inbox/${itemId}/restore`, { method: "POST" });
  await request(`/api/inbox/${itemId}/handled`, { method: "POST", body: { action: "sent", providerResultId: "fake" }, status: 403 });
  await request("/api/connector-actions/action-email-low-risk/execute", { method: "POST", body: {}, status: 403 });
  await request("/api/local-automation/runs", { method: "POST", body: {}, status: 403 });
  await request("/api/connectors/email/connect", { method: "POST", body: { mode: "imap_smtp" }, status: 409 });
  await request("/api/connectors/rss/connect", { method: "POST", body: { feeds: [{ url: "http://169.254.169.254/latest/meta-data" }] }, status: 400 });
  console.log("PASS production HTTP: fail-closed auth, real ingestion, task/snooze/undo, shared single-writer state, disabled unsafe actions");
  await stopServer();
  await startServer();
  assert.equal((await request("/api/tasks"))[0].status, "done");
  assert.equal((await request("/api/inbox"))[0].id, itemId);
  assert.equal((await request("/api/email/inbound", { method: "POST", authenticated: false, headers: { "x-nerva-email-signature": inboundSecret }, body: input })).duplicate, true);
  console.log("PASS production standalone restart preserves acknowledged state and inbound deduplication");

  if (process.argv.includes("--serve")) {
    await request("/api/email/inbound", { method: "POST", authenticated: false, headers: { "x-nerva-email-signature": inboundSecret }, body: {
      ...input, messageId: "browser-task-source", subject: "Customer asks for the next delivery date", text: "Please prepare the delivery schedule for review. This is an isolated test message."
    } });
    // Non-user fixture credentials only. File is private and removed on shutdown.
    const contextPath = path.join(directory, "browser-context.json");
    await writeFile(contextPath, JSON.stringify({ baseURL, token, itemId }), { mode: 0o600 });
    console.log(`Browser fixture ready. Context: ${contextPath}`);
    await new Promise(resolve => { process.once("SIGTERM", resolve); process.once("SIGINT", resolve); });
  }
} finally {
  await stopServer();
  if (databaseStarted) await exec("pg_ctl", ["-D", path.join(directory, "data"), "-m", "immediate", "-w", "stop"]).catch(() => {});
  await rm(directory, { recursive: true, force: true });
}
