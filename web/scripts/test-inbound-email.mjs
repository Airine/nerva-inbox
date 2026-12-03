import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { loadTS } from "./test-support/load-ts.mjs";

const root = new URL("../", import.meta.url);
const lib = loadTS(fileURLToPath(new URL("lib/inbound-email.ts", root)));
const request = value => new Request("https://inbox.example/api/email/inbound", {
  method: "POST", headers: { "content-type": "application/json" }, body: typeof value === "string" ? value : JSON.stringify(value)
});
const raw = [
  "From: =?UTF-8?B?5byg5LiJ?= <sender@example.com>",
  "To: alias@inbox.example",
  "Subject: =?UTF-8?B?5L2g5aW9?=",
  "Message-ID: <mime-fixture@example.com>",
  "MIME-Version: 1.0",
  'Content-Type: multipart/alternative; boundary="test-boundary"',
  "", "--test-boundary",
  "Content-Type: text/plain; charset=utf-8",
  "Content-Transfer-Encoding: quoted-printable", "", "=E4=BD=A0=E5=A5=BD world",
  "--test-boundary", "Content-Type: text/html; charset=utf-8", "Content-Transfer-Encoding: base64", "",
  Buffer.from("<p>你好 world</p>").toString("base64"), "--test-boundary--", ""
].join("\r\n");
const envelope = bytes => ({ provider: "cloudflare_email_routing", envelope: { from: "bounce@example.com", to: "alias@inbox.example" }, rawMimeBase64: bytes.toString("base64"), rawSize: bytes.byteLength });
const normalized = await lib.parseInboundEmail(envelope(Buffer.from(raw)), true);
assert.equal(normalized.subject, "你好");
assert.equal(normalized.from, "张三 <sender@example.com>");
assert.equal(normalized.messageId, "<mime-fixture@example.com>");
assert.match(normalized.text, /你好 world/);
assert.match(normalized.html, /<p>你好 world<\/p>/);
assert.equal(normalized.rawMime, undefined);
assert.equal(normalized.to, "alias@inbox.example");
const binaryRaw = Buffer.concat([Buffer.from("From: sender@example.com\r\nTo: alias@inbox.example\r\nSubject: Latin body\r\nContent-Type: text/plain; charset=iso-8859-1\r\nContent-Transfer-Encoding: 8bit\r\n\r\ncaf"), Buffer.from([0xe9])]);
assert.equal((await lib.parseInboundEmail(envelope(binaryRaw), true)).text.trim(), "café");
const first = await lib.parseInboundEmail({ to: "alias@inbox.example", from: "sender@example.com", subject: "Same", text: "One" });
const second = await lib.parseInboundEmail({ to: "alias@inbox.example", from: "sender@example.com", subject: "Same", text: "Two" });
assert.notEqual(first.messageId, second.messageId);
assert.equal(first.messageId, (await lib.parseInboundEmail({ to: "alias@inbox.example", from: "sender@example.com", subject: "Same", text: "One" })).messageId);
console.log("PASS MIME encoded headers, multipart, quoted-printable, base64, binary charsets and content dedup IDs");

for (const invalid of [null, [], {}, { to: 1, text: "x" }, { to: "invalid", text: "x" }, { to: "a@example.com", subject: "x\r\nInjected: true", text: "x" }, { to: "a@example.com", text: {} }, { to: "a@example.com", text: "x", receivedAt: "not-a-date" }, { to: "a@example.com", rawMimeBase64: "@@@@" }]) {
  await assert.rejects(lib.parseInboundEmail(invalid), lib.InboundEmailError);
}
await assert.rejects(lib.parseInboundEmail({ ...envelope(Buffer.from(raw)), rawSize: 3 }, true), /rawSize/);
await assert.rejects(lib.parseInboundEmail({ to: "a@example.com", text: "x".repeat(lib.MAX_INBOUND_MIME_BYTES + 1) }), error => error.status === 413);
const tooManyParts = "Subject: many\r\nContent-Type: multipart/mixed; boundary=x\r\n\r\n" + "--x\r\nContent-Type: text/plain\r\n\r\nx\r\n".repeat(110) + "--x--";
await assert.rejects(lib.parseInboundEmail({ to: "a@example.com", rawMime: tooManyParts }), /parser safety limit/);
await assert.rejects(lib.readBoundedJSON(request("{")), /Invalid JSON/);
await assert.rejects(lib.readBoundedJSON(new Request("https://test", { method: "POST", headers: { "content-type": "text/plain" }, body: "{}" })), /application\/json/);
await assert.rejects(lib.readBoundedJSON(new Request("https://test", { method: "POST", headers: { "content-type": "application/json", "content-length": String(lib.MAX_INBOUND_JSON_BYTES + 1) }, body: "{}" })), error => error.status === 413);
await assert.rejects(lib.readBoundedJSON(request(" ".repeat(lib.MAX_INBOUND_JSON_BYTES + 1))), error => error.status === 413);
const slow = new Request("https://test", { method: "POST", headers: { "content-type": "application/json" }, body: new ReadableStream({ start() {} }), duplex: "half" });
await assert.rejects(lib.readBoundedJSON(slow, 10), /timed out/);
console.log("PASS JSON/MIME schema validation, body caps, parser limits and read timeout");

let hydrated = 0;
let handled;
let authorized = false;
let storageFailed = false;
const store = {
  verifyInboundEmailSignature: () => authorized,
  ensurePostgresHydrated: async () => { hydrated++; if (storageFailed) throw new Error("database secret"); },
  handleInboundEmail: body => { handled = body; return { ok: true, inboxItemId: "inbox-1", normalizedInboxItem: { text: "private" } }; },
  json: (value, init) => Response.json(value, init)
};
const mocks = { "../../../../lib/server-store": store, "../../../../../lib/server-store": store };
for (const relative of ["app/api/email/inbound/route.ts", "app/api/email/inbound/cloudflare/route.ts"]) {
  const route = loadTS(fileURLToPath(new URL(relative, root)), mocks);
  const unauthorized = await route.POST({ headers: new Headers(), get body() { throw new Error("MUST NOT READ BODY"); } });
  assert.equal(unauthorized.status, 401);
  assert.equal(hydrated, 0);
}
authorized = true;
const directRoute = loadTS(fileURLToPath(new URL("app/api/email/inbound/route.ts", root)), mocks);
assert.equal((await directRoute.POST(request("{"))).status, 400);
assert.equal(hydrated, 0);
assert.equal((await directRoute.POST(request({ to: "alias@inbox.example", rawMime: raw }))).status, 200);
assert.match(handled.text, /你好/);
const cfRoute = loadTS(fileURLToPath(new URL("app/api/email/inbound/cloudflare/route.ts", root)), mocks);
assert.deepEqual(await (await cfRoute.POST(request(envelope(Buffer.from(raw))))).json(), { ok: true, duplicate: false, inboxItemId: "inbox-1" });
storageFailed = true;
const failedStorage = await cfRoute.POST(request(envelope(Buffer.from(raw))));
assert.equal(failedStorage.status, 503);
assert.equal(JSON.stringify(await failedStorage.json()).includes("database secret"), false);
console.log("PASS route auth precedes body/database access; invalid bodies never hydrate; durable errors fail closed");

const worker = loadTS(fileURLToPath(new URL("../cloudflare/email-routing-worker/src/index.ts", root)));
const env = { NERVA_INBOUND_URL: "https://inbound.example/api/email/inbound/cloudflare", NERVA_EMAIL_INBOUND_SECRET: "s".repeat(48) };
for (const url of ["http://inbound.example/api/email/inbound/cloudflare", "https://user:pass@inbound.example/api/email/inbound/cloudflare", "https://inbound.example/wrong", "https://inbound.example/api/email/inbound/cloudflare?token=x", "https://secret.trycloudflare.com/api/email/inbound/cloudflare", "https://127.0.0.1/api/email/inbound/cloudflare"]) assert.throws(() => worker.inboundURL(url));
function message(bytes = binaryRaw, size = bytes.byteLength) {
  const rejects = [];
  return { from: "sender@example.com", to: "alias@inbox.example", headers: new Headers(), raw: new ReadableStream({ start(controller) { controller.enqueue(bytes); controller.close(); } }), rawSize: size, setReject: reason => rejects.push(reason), rejects };
}
const originalFetch = globalThis.fetch;
let fetchCalls = 0;
try {
  globalThis.fetch = async (url, init) => {
    fetchCalls++;
    assert.equal(url.toString(), env.NERVA_INBOUND_URL);
    assert.equal(init.redirect, "error");
    assert(init.signal instanceof AbortSignal);
    assert.equal(init.headers["x-nerva-email-signature"], env.NERVA_EMAIL_INBOUND_SECRET);
    const payload = JSON.parse(init.body);
    assert.deepEqual(Buffer.from(payload.rawMimeBase64, "base64"), binaryRaw);
    assert.equal(payload.rawMime, undefined);
    return Response.json({ ok: true });
  };
  const accepted = message();
  await worker.default.email(accepted, env);
  assert.deepEqual(accepted.rejects, []);
  const oversized = message(binaryRaw, lib.MAX_INBOUND_MIME_BYTES + 1);
  await worker.default.email(oversized, env);
  assert.equal(oversized.rejects.length, 1);
  assert.equal(fetchCalls, 1);
  await assert.rejects(worker.default.email(message(), { ...env, NERVA_EMAIL_INBOUND_SECRET: "short" }), /credentials/);
  globalThis.fetch = async () => new Response("private database error", { status: 503 });
  await assert.rejects(worker.default.email(message(), env), error => error.message === "Inbound delivery unavailable");
  globalThis.fetch = async () => new Response("private account detail", { status: 404 });
  const badRecipient = message();
  await worker.default.email(badRecipient, env);
  assert.deepEqual(badRecipient.rejects, ["Recipient or message is not accepted by this inbox"]);
  globalThis.fetch = async () => Response.json({ ok: false });
  await assert.rejects(worker.default.email(message(), env), /acknowledgement/);
} finally { globalThis.fetch = originalFetch; }
console.log("PASS worker endpoint/credential guards, byte-preserving MIME, bounded delivery and safe failures");
