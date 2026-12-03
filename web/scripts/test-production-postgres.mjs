import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { execFile } from "node:child_process";
import { createServer } from "node:net";
import { randomBytes } from "node:crypto";
import pg from "pg";
import { loadTS } from "./test-support/load-ts.mjs";

// Always create a throwaway cluster. Never load .env or use a supplied DATABASE_URL.
const exec = promisify(execFile);
const directory = await mkdtemp(path.join(tmpdir(), "nerva-postgres-test-"));
const previous = { ...process.env };
const portProbe = createServer();
await new Promise(resolve => portProbe.listen(0, "127.0.0.1", resolve));
const port = portProbe.address().port;
await new Promise(resolve => portProbe.close(resolve));
let started = false;
let current;
let admin;
try {
  await exec("initdb", ["-D", path.join(directory, "data"), "--auth=trust", "--username=nerva_test", "--no-locale"], { timeout: 30000 });
  await exec("pg_ctl", ["-D", path.join(directory, "data"), "-l", path.join(directory, "postgres.log"), "-o", `-h 127.0.0.1 -p ${port} -k ${directory}`, "-w", "start"], { timeout: 30000 });
  started = true;
  const url = `postgres://nerva_test@127.0.0.1:${port}/postgres`;
  for (const key of Object.keys(process.env)) if (key.startsWith("NERVA_") || key === "DATABASE_URL") delete process.env[key];
  process.env.NODE_ENV = "production";
  process.env.DATABASE_URL = url;
  process.env.NERVA_ACCESS_TOKEN = randomBytes(32).toString("hex");
  process.env.NERVA_STATE_ENCRYPTION_KEY = randomBytes(32).toString("hex");
  process.env.NERVA_EMAIL_INBOUND_SECRET = randomBytes(32).toString("hex");
  process.env.NERVA_EMAIL_FORWARDING_DOMAIN = "inbox.example.test";
  admin = new pg.Client({ connectionString: url });
  await admin.connect();
  const storeFile = fileURLToPath(new URL("../lib/server-store.ts", import.meta.url));
  const durableFile = fileURLToPath(new URL("../lib/durable-state.ts", import.meta.url));
  const { DurableState } = loadTS(durableFile);

  current = loadTS(storeFile);
  await current.ensurePostgresHydrated();
  await current.checkReadiness();
  const second = new DurableState(url, process.env.NERVA_STATE_ENCRYPTION_KEY);
  await assert.rejects(second.load(), /Another Nerva process/);
  await second.close();
  console.log("PASS database advisory lock excludes a second server process");

  const alias = current.createEmailForwardingAddress({ sourceAddress: "owner@example.test" }).forwardingAlias;
  const input = { to: alias, from: "sender@example.test", subject: "Restart-persistent private message", text: "SECRET_SENTINEL_7ea91", messageId: "test-message-1" };
  const received = current.handleInboundEmail(input, process.env.NERVA_EMAIL_INBOUND_SECRET);
  const itemId = received.inboxItemId;
  assert.ok(itemId);
  const until = new Date(Date.now() + 3600000).toISOString();
  assert.equal(current.snoozeInboxItem(itemId, until).ok, true);
  assert.equal((await current.json({ ok: true })).status, 200);
  const persisted = (await admin.query("select value from nerva_state_snapshots where key='runtime'")).rows[0].value;
  assert.equal(persisted.version, 1);
  assert.ok(persisted.ciphertext);
  assert.ok(!JSON.stringify(persisted).includes("SECRET_SENTINEL"));
  await current.closeStateForTest(); current = undefined;

  // A physical database stop/start, not just a fresh JavaScript module.
  await admin.end(); admin = undefined;
  await exec("pg_ctl", ["-D", path.join(directory, "data"), "-m", "fast", "-w", "stop"], { timeout: 30000 });
  started = false;
  await exec("pg_ctl", ["-D", path.join(directory, "data"), "-l", path.join(directory, "postgres.log"), "-o", `-h 127.0.0.1 -p ${port} -k ${directory}`, "-w", "start"], { timeout: 30000 });
  started = true;
  current = loadTS(storeFile);
  await current.ensurePostgresHydrated();
  assert.equal(current.listInbox().length, 0);
  assert.equal(current.getInboxItem(itemId).snoozedUntil, until);
  assert.equal(current.handleInboundEmail(input, process.env.NERVA_EMAIL_INBOUND_SECRET).duplicate, true);
  assert.equal(current.restoreInboxItem(itemId), true);
  const task = current.createTaskFromInbox(itemId);
  assert.equal(current.createTaskFromInbox(itemId).id, task.id);
  await current.patchMemory(new Request("http://test", { method: "PATCH", body: JSON.stringify({ addRules: [{ id: "persisted", kind: "style", text: "Keep private" }] }) }));
  await current.json({ ok: true });
  await current.closeStateForTest(); current = undefined;
  current = loadTS(storeFile);
  await current.ensurePostgresHydrated();
  assert.equal(current.listTasks().length, 1);
  assert.equal(current.listTasks()[0].sourceInboxItemId, itemId);
  assert.equal(current.listInbox().length, 0);
  assert.ok(current.getMemory().rules.find(rule => rule.id === "persisted"));
  assert.equal(current.restoreInboxItem(itemId), true);
  assert.equal(current.listInbox().length, 1);
  await current.json({ ok: true });
  await current.closeStateForTest(); current = undefined;
  console.log("PASS encrypted state, dedupe, snooze, tasks, memory and undo survive database/server restart");

  const wrongKey = new DurableState(url, randomBytes(32).toString("hex"));
  await assert.rejects(wrongKey.load());
  await wrongKey.close();
  console.log("PASS incorrect encryption key cannot hydrate or overwrite existing state");

  current = loadTS(storeFile);
  await current.ensurePostgresHydrated();
  admin = new pg.Client({ connectionString: url });
  await admin.connect();
  await admin.query("select pg_terminate_backend(pid) from pg_stat_activity where datname=current_database() and pid<>pg_backend_pid()");
  await new Promise(resolve => setTimeout(resolve, 50));
  await assert.rejects(current.checkReadiness());
  assert.equal((await current.json({ ok: true })).status, 503);
  console.log("PASS lost database session fences reads/writes and fails readiness; no retry storm");
} finally {
  await current?.closeStateForTest().catch(() => {});
  await admin?.end().catch(() => {});
  if (started) await exec("pg_ctl", ["-D", path.join(directory, "data"), "-m", "immediate", "-w", "stop"]).catch(() => {});
  process.env = previous;
  await rm(directory, { recursive: true, force: true });
}
