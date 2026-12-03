import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import * as childProcess from "node:child_process";
import { loadTS } from "./test-support/load-ts.mjs";

const file = fileURLToPath(new URL("../lib/server-store.ts", import.meta.url));
const previous = { ...process.env };
function environment(mode = "development") {
  for (const key of Object.keys(process.env)) if (key.startsWith("NERVA_") || key === "DATABASE_URL") delete process.env[key];
  process.env.NODE_ENV = mode;
  process.env.NERVA_DISABLE_POSTGRES = "1";
}
const mocks = {
  "node:child_process": { ...childProcess, spawnSync: () => ({ status: 1, stdout: "", stderr: "" }) }
};
try {
  environment();
  const store = loadTS(file, mocks);
  assert.equal(store.verifyBridgeRequest(new Request("http://test")), false);
  assert.equal(store.pairBridge({ pairingCode: "anything", deviceName: "test" }), undefined);
  process.env.NERVA_BRIDGE_PAIRING_CODE = "pair-test";
  const paired = store.pairBridge({ pairingCode: "pair-test", deviceName: "test" });
  assert.equal(store.verifyBridgeRequest(new Request("http://test", { headers: { authorization: `Bearer ${paired.deviceToken}` } })), true);
  console.log("PASS bridge fails closed and requires configured pairing code");

  const setup = store.createEmailForwardingAddress({ sourceAddress: "owner@example.com" });
  const mail = text => store.handleInboundEmail({ to: setup.forwardingAlias, from: "sender@example.com", subject: "Please confirm", text }, "dev-inbound-secret");
  assert.equal(mail("First distinct message").ok, true);
  assert.equal(mail("Second distinct message").ok, true);
  assert.equal(store.listInbox().length, 2);
  assert.equal(mail("Second distinct message").duplicate, true);
  const verification = store.handleInboundEmail({ to: setup.forwardingAlias, from: "forwarding-noreply@google.com", subject: "Gmail Forwarding Confirmation", text: "Keep this confirmation visible" }, "dev-inbound-secret");
  assert.ok(verification.normalizedInboxItem);
  assert.equal(store.listInbox().length, 3);
  console.log("PASS forwarding preserves confirmation messages and content-based deduplication");

  let failSecondFeed = true;
  let fetches = 0;
  const rss = loadTS(file, { ...mocks, "./safe-fetch": {
    validatePublicURL: input => new URL(input),
    fetchPublicText: async input => {
      fetches++;
      if (input === "https://second.example/feed" && failSecondFeed) throw new Error("fixture upstream failed");
      if (input === "https://first.example/feed") return '<rss><channel><item><guid>stable-1</guid><title>First item</title><link>https://article.example/item</link><description>Body</description></item></channel></rss>';
      return "<rss><channel></channel></rss>";
    }
  } });
  await rss.connectProvider("rss", { feeds: [{ url: "https://first.example/feed" }, { url: "https://second.example/feed" }], summaryProvider: "local" });
  const failed = await rss.syncConnector("rss");
  assert.equal(failed.httpStatus, 502);
  assert.equal(rss.listInbox().length, 0);
  failSecondFeed = false;
  const before = fetches;
  const [a, b] = await Promise.all([rss.syncConnector("rss"), rss.syncConnector("rss")]);
  assert.equal(a, b);
  assert.equal(a.run.itemCount, 1);
  assert.equal(rss.listInbox().length, 1);
  assert.equal(fetches - before, 3);
  console.log("PASS failed RSS batches do not lose seen IDs; concurrent sync is coalesced");

  const email = loadTS(file, mocks);
  const fetchBefore = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response("unavailable", { status: 502 });
    await email.connectProvider("email", { fixtureUrl: "https://fixture.example/email" });
    const result = await email.syncConnector("email", { strict: false });
    assert.equal(result.httpStatus, 502);
    assert.equal(email.listInbox().length, 0);
  } finally { globalThis.fetch = fetchBefore; }
  console.log("PASS connector errors never synthesize successful inbox data");

  const pending = await store.executeConnectorAction("action-wechat-pending", { payload: { text: "Reviewed content" } });
  assert.ok(pending.approval?.payloadHash);
  assert.equal(store.approve(pending.approval.id, true).status, "approved");
  const changed = await store.executeConnectorAction("action-wechat-pending", { payload: { text: "Unreviewed content" } });
  assert.equal(changed.httpStatus, 409);
  assert.match(changed.error, /Approval does not match/);
  console.log("PASS approved action payload cannot be changed at execution");

  environment("production");
  const production = loadTS(file, mocks);
  assert.equal(production.verifyInboundEmailSignature("dev-inbound-secret"), false);
  process.env.NERVA_EMAIL_INBOUND_SECRET = "short";
  assert.equal(production.verifyInboundEmailSignature("short"), false);
  assert.equal((await production.executeConnectorAction("action-email-low-risk")).httpStatus, 403);
  assert.equal((await production.startLocalAutomationRun({})).httpStatus, 403);
  assert.equal((await production.connectProvider("email", { mode: "imap_smtp" })).httpStatus, 409);
  assert.equal(production.nextLocalAutomationRunForBridge(), undefined);
  assert.ok(production.listConnectors().every(item => item.status !== "connected"));
  await assert.rejects(production.ensurePostgresHydrated(), /configuration/);
  console.log("PASS production rejects unsafe config, fixtures, incomplete IMAP, and external writes");

  environment();
  delete process.env.NERVA_DISABLE_POSTGRES;
  let release;
  let fail = false;
  class FakeDurableState {
    async load() { return undefined; }
    assertHealthy() {}
    async save() { if (fail) throw new Error("database unavailable"); await new Promise(resolve => { release = resolve; }); }
  }
  const durable = loadTS(file, { ...mocks, "./durable-state": { DurableState: FakeDurableState } });
  await durable.ensurePostgresHydrated();
  let replied = false;
  const response = durable.json({ ok: true }).then(value => { replied = true; return value; });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(replied, false);
  release();
  assert.equal((await response).status, 200);
  fail = true;
  assert.equal((await durable.json({ ok: true })).status, 503);
  console.log("PASS responses await durable save and report persistence failure");
  class InvalidSnapshot extends FakeDurableState { async load() { return { messages: "corrupted" }; } }
  const corrupt = loadTS(file, { ...mocks, "./durable-state": { DurableState: InvalidSnapshot } });
  await assert.rejects(corrupt.ensurePostgresHydrated(), /Invalid or unsupported state snapshot/);
  console.log("PASS invalid snapshots cannot silently become an empty workspace");
} finally { process.env = previous; }
