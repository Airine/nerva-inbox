import { createServer } from "node:http";
import { createServer as createNetServer } from "node:net";
import { createSecureContext, TLSSocket } from "node:tls";
import { mkdtemp, writeFile, chmod, rm, readFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";

const baseUrl = process.env.NERVA_BASE_URL ?? "http://localhost:3100";
const serverStoreSource = await readFile(new URL("../lib/server-store.ts", import.meta.url), "utf8");
assert(serverStoreSource.includes("cleanLarkCLIOutput"), "Lark CLI errors should remove noisy proxy warnings before surfacing to the user");
assert(serverStoreSource.includes("lark-cli network request failed"), "Lark CLI fetch failures should be rewritten into a concise user-facing network/proxy error");
assert(serverStoreSource.includes("replace(/\\[lark-cli\\]\\s+\\[WARN\\]\\s+proxy detected:[^\\n]*(?:\\n|$)/gi"), "Lark CLI proxy warnings should be stripped even when appended to command failure output");
assert(serverStoreSource.includes("audit-sync-lark-empty-${state.runCount}-${Date.now()}-${auditLog.length}"), "Lark empty-sync audits should use unique ids across rapid syncs");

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

const syncedInboxItemIds = new Set();
const larkMailReadScope = "mail:user_mailbox.message:readonly mail:user_mailbox.message.address:read mail:user_mailbox.message.subject:read mail:user_mailbox.message.body:read";

function trackSyncedInboxItems(sync) {
  const items = sync?.workerOutput?.normalizedInboxItems ?? (sync?.workerOutput?.normalizedInboxItem ? [sync.workerOutput.normalizedInboxItem] : []);
  for (const item of items) {
    if (item?.id) syncedInboxItemIds.add(item.id);
  }
}

function auditActions(workerOutput) {
  const entries = [
    ...(workerOutput?.auditLogs ?? []),
    ...(workerOutput?.auditLog ? [workerOutput.auditLog] : [])
  ];
  return entries.map((entry) => entry?.action).filter(Boolean);
}

async function archiveSyncedInboxItems() {
  for (const id of syncedInboxItemIds) {
    await fetch(`${baseUrl}/api/inbox/${id}/archive`, { method: "POST" }).catch(() => undefined);
  }
}

async function restoreLocalConnectorConfig() {
  await fetch(`${baseUrl}/api/connectors/lark/connect`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ cliPath: "/opt/homebrew/bin/lark-cli", profile: "", chatId: "" })
  }).catch(() => undefined);
  await fetch(`${baseUrl}/api/connectors/email/connect`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ mode: "lark_mail", cliPath: "/opt/homebrew/bin/lark-cli", mailbox: "" })
  }).catch(() => undefined);
}

async function waitForFile(path, attempts = 20) {
  for (let i = 0; i < attempts; i += 1) {
    try {
      await readFile(path, "utf8");
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }
  throw new Error(`Timed out waiting for ${path}`);
}

async function waitForLarkAuthStatus(sessionId, expectedStatus, attempts = 20) {
  let latest;
  for (let i = 0; i < attempts; i += 1) {
    latest = await request("/api/connectors/lark/status");
    if (latest.authSession?.sessionId === sessionId && latest.authSession?.status === expectedStatus) {
      return latest;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`Timed out waiting for lark auth session ${sessionId} to become ${expectedStatus}; latest=${JSON.stringify(latest?.authSession)}`);
}

async function listen(server) {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return server.address().port;
}

const fixtureServer = createServer((request, response) => {
  if (request.url === "/rss.xml") {
    response.writeHead(200, { "content-type": "application/rss+xml" });
    response.end(`<?xml version="1.0"?>
      <rss version="2.0"><channel><title>Nerva Feed</title>
      <item>
        <guid>rss-real-1</guid>
        <title>RSS connector pulled a real feed item</title>
        <link>https://example.com/rss-real-1</link>
        <description>Feed item fetched over HTTP and normalized into the inbox.</description>
        <pubDate>Thu, 11 Jun 2026 09:00:00 GMT</pubDate>
      </item>
      </channel></rss>`);
    return;
  }
  if (request.url === "/email.json") {
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({
      messages: [
        {
          id: "email-real-1",
          from: "ana@example.com",
          subject: "Email connector pulled a configured message",
          summary: "Email fixture fetched through configured connector setup.",
          text: "Please review the updated clause.",
          tags: ["Email", "Configured"]
        }
      ]
    }));
    return;
  }
  response.writeHead(404).end();
});
const fixturePort = await listen(fixtureServer);
const tmp = await mkdtemp(join(tmpdir(), "nerva-lark-cli-"));
const imapMessage = [
  "From: Ana <ana@example.com>",
  "Subject: Email connector pulled a real IMAP message",
  "Date: Thu, 11 Jun 2026 09:00:00 +0800",
  "",
  "Please review the updated clause from the IMAP server."
].join("\r\n");
const imapServer = createNetServer((socket) => {
  socket.on("error", () => {});
  socket.setEncoding("utf8");
  socket.write("* OK Nerva mock IMAP\r\n");
  socket.on("data", (chunk) => {
    const text = String(chunk);
    const tag = text.match(/^(\S+)/)?.[1] || "A";
    if (text.includes("LOGIN")) socket.write(`${tag} OK LOGIN completed\r\n`);
    else if (text.includes("SELECT")) socket.write(`* 1 EXISTS\r\n${tag} OK SELECT completed\r\n`);
    else if (text.includes("UID SEARCH UNSEEN")) socket.write(`* SEARCH\r\n${tag} OK SEARCH completed\r\n`);
    else if (text.includes("UID SEARCH ALL")) socket.write(`* SEARCH 101\r\n${tag} OK SEARCH completed\r\n`);
    else if (text.includes("UID FETCH")) socket.write(`* 1 FETCH (UID 101 RFC822 {${Buffer.byteLength(imapMessage)}}\r\n${imapMessage}\r\n)\r\n${tag} OK FETCH completed\r\n`);
    else if (text.includes("LOGOUT")) {
      socket.write(`* BYE\r\n${tag} OK LOGOUT completed\r\n`);
      socket.end();
    } else socket.write(`${tag} OK completed\r\n`);
  });
});
let smtpTranscript = "";
let smtpUpgraded = false;
const smtpKeyPath = join(tmp, "smtp.key");
const smtpCertPath = join(tmp, "smtp.crt");
execFileSync("openssl", [
  "req",
  "-x509",
  "-newkey",
  "rsa:2048",
  "-nodes",
  "-days",
  "1",
  "-subj",
  "/CN=127.0.0.1",
  "-keyout",
  smtpKeyPath,
  "-out",
  smtpCertPath
], { stdio: "ignore" });
const smtpSecureContext = createSecureContext({
  key: await readFile(smtpKeyPath),
  cert: await readFile(smtpCertPath)
});
const smtpServer = createNetServer((socket) => {
  socket.on("error", () => {});
  socket.setEncoding("utf8");
  socket.write("220 Nerva mock SMTP\r\n");
  const handleSMTP = (stream, chunk) => {
    const text = String(chunk);
    smtpTranscript += text;
    if (text.startsWith("EHLO") || text.startsWith("HELO")) stream.write(smtpUpgraded ? "250-nerva.local\r\n250 OK\r\n" : "250-nerva.local\r\n250-STARTTLS\r\n250 OK\r\n");
    else if (text.startsWith("STARTTLS")) {
      stream.write("220 Ready to start TLS\r\n");
      socket.removeListener("data", plainHandler);
      const tlsSocket = new TLSSocket(socket, { isServer: true, secureContext: smtpSecureContext });
      smtpUpgraded = true;
      tlsSocket.setEncoding("utf8");
      tlsSocket.on("error", () => {});
      tlsSocket.on("data", (secureChunk) => handleSMTP(tlsSocket, secureChunk));
    }
    else if (!smtpUpgraded) stream.write("530 Must issue STARTTLS first\r\n");
    else if (text.startsWith("MAIL FROM")) stream.write("250 OK\r\n");
    else if (text.startsWith("RCPT TO")) stream.write("250 OK\r\n");
    else if (text.startsWith("DATA")) stream.write("354 End data with <CR><LF>.<CR><LF>\r\n");
    else if (text.includes("\r\n.\r\n")) stream.write("250 queued\r\n");
    else if (text.startsWith("QUIT")) {
      stream.write("221 bye\r\n");
      stream.end();
    } else stream.write("250 OK\r\n");
  };
  const plainHandler = (chunk) => handleSMTP(socket, chunk);
  socket.on("data", plainHandler);
});
const imapPort = await listen(imapServer);
const smtpPort = await listen(smtpServer);
const larkCliPath = join(tmp, "lark-cli");
const larkFailCliPath = join(tmp, "lark-cli-fail");
const larkSendLog = join(tmp, "lark-send.json");
const larkAuthLog = join(tmp, "lark-auth.json");
const larkCalendarCreateLog = join(tmp, "lark-calendar-create.json");
const larkCalendarUpdateLog = join(tmp, "lark-calendar-update.json");
const larkRunToken = Date.now().toString(36);
await writeFile(larkCliPath, `#!/usr/bin/env node
const args = process.argv.slice(2);
const fs = require("node:fs");
if (args.includes("--version")) {
  console.log("lark-cli mock 1.0.0");
  process.exit(0);
}
if (args.includes("auth") && args.includes("login") && args.includes("--no-wait")) {
  console.log(JSON.stringify({ device_code: "device_mock_1", expires_in: 600, verification_url: "https://accounts.feishu.cn/oauth/v1/device/verify?user_code=MOCK-1234" }));
  process.exit(0);
}
if (args.includes("auth") && args.includes("login") && args.includes("--device-code")) {
  setTimeout(() => {
    fs.writeFileSync(${JSON.stringify(larkAuthLog)}, JSON.stringify({ args }));
    console.log(JSON.stringify({ ok: true }));
    process.exit(0);
  }, 250);
  return;
}
if (args.includes("im") && args.includes("+messages-send")) {
  fs.writeFileSync(${JSON.stringify(larkSendLog)}, JSON.stringify({ args }));
  const text = args[args.indexOf("--text") + 1] || "missing_text";
  const suffix = text.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 36) || "empty";
  console.log(JSON.stringify({ ok: true, messageId: "om_mock_" + suffix }));
  process.exit(0);
}
if (args.includes("im") && args.includes("+messages-reply")) {
  fs.writeFileSync(${JSON.stringify(larkSendLog)}, JSON.stringify({ args }));
  const text = args[args.indexOf("--text") + 1] || "missing_text";
  const suffix = text.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 36) || "empty";
  console.log(JSON.stringify({ ok: true, messageId: "om_reply_mock_" + suffix }));
  process.exit(0);
}
if (args.includes("im") && args.includes("+chat-messages-list")) {
  console.log(JSON.stringify({ messages: [
    { id: "lark-real-${larkRunToken}-1", chatId: "oc_eng_oncall", sender: "Devin", text: "Lark CLI connector pulled a configured IM message" },
    { id: "lark-real-${larkRunToken}-2", chatId: "oc_eng_oncall", sender: "Iris", text: "Second Lark CLI message from the same sync batch" }
  ] }));
  process.exit(0);
}
if (args.includes("calendar") && args.includes("+agenda")) {
  if (!args.includes("--start") || !args.includes("--end")) {
    console.error("calendar agenda missing default sync window");
    process.exit(8);
  }
  console.log(JSON.stringify({ events: [
    { id: "cal-real-${larkRunToken}-1", title: "Customer checkpoint", start: "2026-06-11T15:00:00+08:00" },
    { id: "cal-real-${larkRunToken}-2", title: "Design review", start: "2026-06-11T17:00:00+08:00" }
  ] }));
  process.exit(0);
}
if (args.includes("calendar") && args.includes("+create")) {
  fs.writeFileSync(${JSON.stringify(larkCalendarCreateLog)}, JSON.stringify({ args }));
  console.log(JSON.stringify({ ok: true, eventId: "cal_mock_created_1" }));
  process.exit(0);
}
if (args.includes("calendar") && args.includes("+update")) {
  fs.writeFileSync(${JSON.stringify(larkCalendarUpdateLog)}, JSON.stringify({ args }));
  console.log(JSON.stringify({ ok: true, eventId: "cal_mock_updated_1" }));
  process.exit(0);
}
console.log(JSON.stringify({ ok: true, args }));
`, "utf8");
await chmod(larkCliPath, 0o755);
await writeFile(larkFailCliPath, `#!/usr/bin/env node
const args = process.argv.slice(2);
if (args.includes("--version")) {
  console.log("lark-cli fail mock 1.0.0");
  process.exit(0);
}
if (args.includes("calendar") && args.includes("+agenda")) {
  console.error(JSON.stringify({
    ok: false,
    error: { type: "missing_scope", message: "missing required scope(s): calendar:calendar.event:read" }
  }));
  process.exit(1);
}
if (args.includes("calendar") && args.includes("+create")) {
  console.error(JSON.stringify({
    ok: false,
    error: { type: "missing_scope", message: "missing required scope(s): calendar:calendar.event:create calendar:calendar.event:update" },
    _notice: { update: { current: "1.0.23", latest: "1.0.53" } }
  }));
  process.exit(1);
}
if (args.includes("im") && args.includes("+messages-search")) {
  console.error(JSON.stringify({
    ok: false,
    error: { type: "missing_scope", message: "missing required scope(s): im:message:read" }
  }));
  process.exit(1);
}
if (args.includes("im") && args.includes("+messages-send")) {
  console.error(JSON.stringify({
    ok: false,
    error: { type: "missing_scope", message: "missing required scope(s): im:message.send_as_user" }
  }));
  process.exit(1);
}
if (args.includes("im") && args.includes("+messages-reply")) {
  console.error(JSON.stringify({
    ok: false,
    error: { type: "missing_scope", message: "missing required scope(s): im:message.send_as_user" }
  }));
  process.exit(1);
}
console.log(JSON.stringify({ ok: true, args }));
`, "utf8");
await chmod(larkFailCliPath, 0o755);

try {
const status = await request("/api/connectors/wechat/status");
assert(status.provider === "wechat", `unexpected status provider ${status.provider}`);
assert(status.status === "coming_soon", `wechat should be coming soon, got ${status.status}`);
assert("lastSyncStatus" in status, "status missing lastSyncStatus");
assert(status.setup?.setupType === "coming_soon", "wechat status should expose coming soon setup");
assert(status.setup?.disabled === true, "wechat setup should be disabled");

const testResult = await request("/api/connectors/wechat/test", { method: "POST" });
assert(testResult.ok === false, "wechat test should not report active readiness");
assert(testResult.provider === "wechat", `unexpected test provider ${testResult.provider}`);
assert(testResult.availability === "coming_soon", "wechat test should report coming soon availability");

const emailConnectorConfig = {
  mode: "imap_smtp",
  account: "maya@example.com",
  imapHost: "127.0.0.1",
  imapPort,
  imapUser: "maya@example.com",
  imapPassword: "imap-secret",
  imapSecure: false,
  smtpHost: "127.0.0.1",
  smtpPort,
  smtpUser: "maya@example.com",
  smtpPassword: "smtp-secret",
  smtpFrom: "maya@example.com",
  smtpSecure: false,
  smtpStartTls: true
};

for (const provider of ["email", "lark", "rss"]) {
  const bodies = {
    email: emailConnectorConfig,
    lark: { cliPath: larkCliPath, profile: "mock", chatId: "oc_eng_oncall" },
    rss: { feeds: [{ url: `http://127.0.0.1:${fixturePort}/rss.xml`, title: "Nerva Feed" }], summaryProvider: "local" }
  };
  const setup = await request(`/api/connectors/${provider}/connect`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(bodies[provider])
  });
  assert(setup.provider === provider, `${provider} setup returned wrong provider`);
  if (provider === "lark") {
    assert(setup.commands?.calendarUpdate?.includes("calendar +update"), "lark setup should expose calendar update command");
  }
  if (provider === "email") {
    assert(!JSON.stringify(setup).includes("imap-secret"), "email connect leaked IMAP password");
    assert(!JSON.stringify(setup).includes("smtp-secret"), "email connect leaked SMTP password");
    assert(setup.configSummary?.imapCredentialsStored === true, "email connect should report stored IMAP credentials");
    assert(setup.configSummary?.smtpCredentialsStored === true, "email connect should report stored SMTP credentials");
  }
}

const emailStatus = await request("/api/connectors/email/status");
assert(!JSON.stringify(emailStatus).includes("imap-secret"), "email status leaked IMAP password");
assert(!JSON.stringify(emailStatus).includes("smtp-secret"), "email status leaked SMTP password");
assert(emailStatus.configSummary?.imapCredentialsStored === true, "email status should report stored IMAP credentials");
assert(emailStatus.configSummary?.smtpCredentialsStored === true, "email status should report stored SMTP credentials");

const larkTest = await request("/api/connectors/lark/test", { method: "POST" });
assert(larkTest.provider === "lark", `unexpected lark test provider ${larkTest.provider}`);
assert(larkTest.bridge?.required === true, "lark test should require local bridge");
assert(larkTest.bridge?.capabilityCheck === `${larkCliPath} --version`, "lark test missing configured capability check");
assert(larkTest.bridge?.cliInstalled === true, "lark test should execute the configured cli");
assert(larkTest.bridge?.version?.includes("lark-cli mock"), "lark test should return cli version output");
assert(larkTest.bridge?.capabilities?.imRead?.ok === true, "lark test should verify IM read capability");
assert(larkTest.bridge.capabilities.imRead.command.includes("--format json"), "lark IM capability command should request JSON output");
assert(larkTest.bridge?.capabilities?.imSendDryRun?.ok === true, "lark test should verify IM send dry-run capability");
assert(larkTest.bridge.capabilities.imSendDryRun.command.includes("im +messages-send"), "lark IM send capability command should use messages-send");
assert(larkTest.bridge.capabilities.imSendDryRun.command.includes("--dry-run"), "lark IM send capability command should be a dry-run");
assert(!larkTest.bridge.capabilities.imSendDryRun.command.includes("--format"), "lark IM send capability command should omit unsupported --format");
assert(larkTest.bridge?.capabilities?.calendarRead?.ok === true, "lark test should verify Calendar read capability");
assert(larkTest.bridge?.capabilities?.calendarCreateDryRun?.ok === true, "lark test should verify Calendar create dry-run capability");
assert(larkTest.bridge?.capabilities?.calendarUpdateDryRun?.ok === true, "lark test should verify Calendar update dry-run capability");

const larkStatus = await request("/api/connectors/lark/status");
assert(larkStatus.configSummary?.commands?.imSync?.includes("im +chat-messages-list"), "lark status should expose the configured IM sync command");
assert(!larkStatus.configSummary?.commands?.imSync?.includes("--profile mock --profile mock"), "lark status should not duplicate profile flags in IM sync command");
assert(larkStatus.configSummary?.commands?.messagesSearch?.includes("im +messages-search"), "lark status should expose the messages-search command");
assert(larkStatus.configSummary?.commands?.calendarUpdate?.includes("calendar +update"), "lark status should expose calendar update command");
assert(larkStatus.readiness?.imSend?.status === "ready", `mock lark IM send readiness should be ready, got ${larkStatus.readiness?.imSend?.status}`);
assert(larkStatus.readiness.imSend.command.includes("im +messages-send") && larkStatus.readiness.imSend.command.includes("--dry-run"), "lark IM send readiness should probe the send dry-run");
assert(!larkStatus.readiness.imSend.command.includes("--format"), "lark IM send readiness should omit unsupported --format");
assert(larkStatus.readiness?.calendarWrite?.status === "ready", `mock lark calendar write readiness should be ready, got ${larkStatus.readiness?.calendarWrite?.status}`);
assert(larkStatus.readiness.calendarWrite.command.includes("+create") && larkStatus.readiness.calendarWrite.command.includes("+update"), "lark calendar write readiness should probe create and update dry-runs");

const larkAuth = await request("/api/connectors/lark/auth", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ scopeKind: "calendar_write" })
});
assert(larkAuth.verificationUrl === "https://accounts.feishu.cn/oauth/v1/device/verify?user_code=MOCK-1234", "lark auth should return verification URL for the frontend to open");
assert(larkAuth.command.includes("calendar:calendar.event:read"), "lark auth should request calendar read together with write scopes");
assert(larkAuth.command.includes("auth login") && larkAuth.command.includes("calendar:calendar.event:create calendar:calendar.event:update"), "lark auth should request calendar write scopes");
assert(larkAuth.completionCommand.includes("--device-code device_mock_1"), "lark auth should start a device-code completion command");
const larkAuthPendingStatus = await request("/api/connectors/lark/status");
assert(larkAuthPendingStatus.authSession?.sessionId === larkAuth.sessionId, "lark status should expose the latest auth session id");
assert(larkAuthPendingStatus.authSession?.status === "pending", "lark status should expose pending auth session state immediately after auth starts");
assert(larkAuthPendingStatus.authSession?.verificationUrl === larkAuth.verificationUrl, "lark status should expose the auth verification URL");
await waitForFile(larkAuthLog);
const larkAuthCompletion = JSON.parse(await readFile(larkAuthLog, "utf8"));
assert(larkAuthCompletion.args.includes("--device-code") && larkAuthCompletion.args.includes("device_mock_1"), "lark auth should run device-code completion in the background");
const larkAuthCompletedStatus = await waitForLarkAuthStatus(larkAuth.sessionId, "completed");
assert(larkAuthCompletedStatus.authSession?.status === "completed", "lark status should update auth session state after device-code completion exits");

const larkMailAuth = await request("/api/connectors/lark/auth", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ scopeKind: "mail_read" })
});
assert(larkMailAuth.scope === larkMailReadScope, "lark mail auth should request Feishu Mail user mailbox read scopes only");
assert(larkMailAuth.command.includes(larkMailReadScope), "lark mail auth command should include user mailbox read scopes");
assert(!larkMailAuth.command.includes("calendar:calendar.event:create"), "lark mail auth command should not request calendar write scope");

await request("/api/connectors/lark/connect", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ cliPath: larkFailCliPath, profile: "", chatId: "" })
});
const larkStatusAfterReconnect = await request("/api/connectors/lark/status");
assert(!larkStatusAfterReconnect.authSession, "lark reconnect should clear stale auth sessions from the previous CLI path");
assert(larkStatusAfterReconnect.readiness?.im?.status === "blocked", "blocked Lark IM read readiness should surface read scope failures");
assert(larkStatusAfterReconnect.readiness?.im?.authAction?.provider === "lark", "blocked Lark IM read readiness should expose a frontend auth action");
assert(larkStatusAfterReconnect.readiness?.im?.authAction?.endpoint === "/api/connectors/lark/auth", "blocked Lark IM read readiness should expose the auth endpoint");
assert(larkStatusAfterReconnect.readiness?.im?.authAction?.scopeKind === "im_read", "blocked Lark IM read readiness should request IM read auth");
assert(larkStatusAfterReconnect.readiness?.imSend?.status === "blocked", "blocked Lark IM send readiness should surface send scope failures");
assert(larkStatusAfterReconnect.readiness?.imSend?.reason?.includes("im:message.send_as_user"), "blocked Lark IM send readiness should name the missing send scope");
assert(larkStatusAfterReconnect.readiness?.imSend?.authAction?.provider === "lark", "blocked Lark IM send readiness should expose a frontend auth action");
assert(larkStatusAfterReconnect.readiness?.imSend?.authAction?.endpoint === "/api/connectors/lark/auth", "blocked Lark IM send readiness should expose the auth endpoint");
assert(larkStatusAfterReconnect.readiness?.imSend?.authAction?.scopeKind === "im_send", "blocked Lark IM send readiness should request IM send auth");
assert(larkStatusAfterReconnect.readiness?.calendar?.status === "blocked", "blocked Lark Calendar read readiness should surface read scope failures");
assert(larkStatusAfterReconnect.readiness?.calendar?.authAction?.provider === "lark", "blocked Lark Calendar read readiness should expose a frontend auth action");
assert(larkStatusAfterReconnect.readiness?.calendar?.authAction?.endpoint === "/api/connectors/lark/auth", "blocked Lark Calendar read readiness should expose the auth endpoint");
assert(larkStatusAfterReconnect.readiness?.calendar?.authAction?.scopeKind === "calendar_read", "blocked Lark Calendar read readiness should request calendar read auth");
assert(larkStatusAfterReconnect.readiness?.calendarWrite?.remediation?.includes("Authorize in Feishu"), "blocked Lark Calendar write readiness should direct users to the frontend authorization CTA");
assert(larkStatusAfterReconnect.readiness?.calendarWrite?.authAction?.provider === "lark", "blocked Lark Calendar write readiness should expose a frontend auth action");
assert(larkStatusAfterReconnect.readiness?.calendarWrite?.authAction?.endpoint === "/api/connectors/lark/auth", "blocked Lark Calendar write readiness should expose the auth endpoint");
assert(larkStatusAfterReconnect.readiness?.calendarWrite?.authAction?.scopeKind === "calendar_write", "blocked Lark Calendar write readiness should request calendar write auth");
const larkSyncFailed = await fetch(`${baseUrl}/api/connectors/lark/sync`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ strict: true })
});
assert(larkSyncFailed.status === 502, `failed lark IM sync should return 502, got ${larkSyncFailed.status}`);
const larkSyncFailedBody = await larkSyncFailed.json();
assert(larkSyncFailedBody.authAction?.provider === "lark", "failed lark IM sync should expose a Lark auth action");
assert(larkSyncFailedBody.authAction?.scopeKind === "im_read", "failed lark IM sync should request IM read authorization");
const larkCalendarSyncFailed = await fetch(`${baseUrl}/api/connectors/lark/sync`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ kind: "calendar", strict: true })
});
assert(larkCalendarSyncFailed.status === 502, `failed lark Calendar sync should return 502, got ${larkCalendarSyncFailed.status}`);
const larkCalendarSyncFailedBody = await larkCalendarSyncFailed.json();
assert(larkCalendarSyncFailedBody.authAction?.provider === "lark", "failed lark Calendar sync should expose a Lark auth action");
assert(larkCalendarSyncFailedBody.authAction?.scopeKind === "calendar_read", "failed lark Calendar sync should request Calendar read authorization");
const larkCalendarFailed = await fetch(`${baseUrl}/api/connector-actions/action-lark-calendar-approved/execute`, { method: "POST" });
assert(larkCalendarFailed.status === 502, `failed lark calendar action should return 502, got ${larkCalendarFailed.status}`);
const larkCalendarFailedBody = await larkCalendarFailed.json();
assert(larkCalendarFailedBody.status === "failed", "failed lark calendar action should return failed status");
assert(larkCalendarFailedBody.error.includes("missing_scope") && larkCalendarFailedBody.error.includes("calendar:calendar.event:create"), "failed lark calendar action should surface missing create scope");
assert(larkCalendarFailedBody.authAction?.provider === "lark", "failed lark calendar action should expose a Lark auth action");
assert(larkCalendarFailedBody.authAction?.endpoint === "/api/connectors/lark/auth", "failed lark calendar action should expose the Lark auth endpoint");
assert(larkCalendarFailedBody.authAction?.scopeKind === "calendar_write", "failed lark calendar action should request calendar write authorization");
assert(!larkCalendarFailedBody.error.includes("_notice"), "failed lark calendar action should not expose provider update notices in the user-facing error");
assert(larkCalendarFailedBody.workerOutput?.auditBefore?.action === "external_write_requested", "failed lark calendar action missing pre-write audit");
assert(larkCalendarFailedBody.workerOutput?.auditAfter?.action === "external_write_failed", "failed lark calendar action missing failure audit");
assert(larkCalendarFailedBody.workerOutput?.auditAfter?.detail.includes("Feishu authorization required"), "failed lark calendar audit should explain the authorization remediation");
assert(larkCalendarFailedBody.workerOutput?.auditAfter?.detail.includes("/api/connectors/lark/auth"), "failed lark calendar audit should include the Lark auth endpoint");
const larkImFailed = await fetch(`${baseUrl}/api/connector-actions/action-lark-target-chat/execute`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ payload: { chatId: "oc_missing_im_scope", text: "Needs IM send auth" } })
});
assert(larkImFailed.status === 502, `failed lark IM action should return 502, got ${larkImFailed.status}`);
const larkImFailedBody = await larkImFailed.json();
assert(larkImFailedBody.error.includes("missing_scope") && larkImFailedBody.error.includes("im:message.send_as_user"), "failed lark IM action should surface missing send scope");
assert(larkImFailedBody.authAction?.provider === "lark", "failed lark IM action should expose a Lark auth action");
assert(larkImFailedBody.authAction?.scopeKind === "im_send", "failed lark IM action should request IM send authorization");
assert(larkImFailedBody.workerOutput?.auditAfter?.detail.includes("im_send"), "failed lark IM audit should include the IM send auth scope kind");
await request("/api/connectors/lark/connect", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ cliPath: larkCliPath, profile: "mock", chatId: "oc_eng_oncall" })
});

await request("/api/connectors/lark/connect", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ cliPath: larkCliPath, profile: "mock", chatId: "" })
});
const executedFromTarget = await request("/api/connector-actions/action-lark-target-chat/execute", { method: "POST" });
assert(executedFromTarget.providerOperation?.payload?.chatId === "oc_synced_thread", "lark target-chat action should expose the target chat id in provider operation");
const larkTargetSend = JSON.parse(await readFile(larkSendLog, "utf8"));
assert(larkTargetSend.args.includes("--as") && larkTargetSend.args.includes("user"), "lark target-chat action should send as the authenticated user, not the bot default");
assert(larkTargetSend.args.includes("--chat-id") && larkTargetSend.args.includes("oc_synced_thread"), "lark target-chat action should send to the action target chat id");
const executedFromDraftOverride = await request("/api/connector-actions/action-lark-target-chat/execute", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ payload: { chatId: "oc_draft_thread", messageId: "om_synced_parent", text: "Second draft text" } })
});
assert(executedFromDraftOverride.providerResultId === "om_reply_mock_second_draft_text", `lark draft override should return fresh provider result id, got ${executedFromDraftOverride.providerResultId}`);
assert(executedFromDraftOverride.providerOperation?.operation === "reply_message", "lark draft override should expose a reply operation when parent message id exists");
assert(executedFromDraftOverride.providerOperation?.command?.includes("im +messages-reply"), "lark draft override should expose the real lark-cli reply command");
assert(!executedFromDraftOverride.providerOperation?.command?.includes("--format"), "lark draft override command should omit unsupported IM reply --format flag");
assert(executedFromDraftOverride.providerOperation?.payload?.messageId === "om_synced_parent", "lark draft override should expose parent message id in provider operation");
const larkDraftOverrideSend = JSON.parse(await readFile(larkSendLog, "utf8"));
assert(larkDraftOverrideSend.args.includes("+messages-reply"), "lark draft override should invoke the real lark-cli reply command");
assert(larkDraftOverrideSend.args.includes("--as") && larkDraftOverrideSend.args.includes("user"), "lark draft override reply should send as the authenticated user, not the bot default");
assert(!larkDraftOverrideSend.args.includes("--chat-id"), "lark draft override reply should not pass chat id to lark-cli reply");
assert(larkDraftOverrideSend.args.includes("--message-id") && larkDraftOverrideSend.args.includes("om_synced_parent"), "lark draft override should pass parent message id to lark-cli reply");
assert(larkDraftOverrideSend.args.includes("--text") && larkDraftOverrideSend.args.includes("Second draft text"), "lark draft override should send current draft text");
assert(!larkDraftOverrideSend.args.includes("--format"), "lark draft override should omit unsupported IM reply --format flag");
await request("/api/connectors/lark/connect", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ cliPath: larkCliPath, profile: "mock", chatId: "oc_eng_oncall" })
});

await request("/api/connectors/email/connect", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(emailConnectorConfig)
});

const emailTest = await request("/api/connectors/email/test", { method: "POST" });
assert(emailTest.health?.imapReachable === true, "email test should reach configured IMAP host");
assert(emailTest.health?.smtpReachable === true, "email test should reach configured SMTP host");
assert(emailTest.health?.smtpStartTlsAdvertised === true, "email test should verify configured SMTP STARTTLS support");

const before = await request("/api/inbox");
for (const provider of ["email", "lark", "rss"]) {
  const sync = await request(`/api/connectors/${provider}/sync`, { method: "POST" });
  assert(sync.provider === provider, `unexpected sync provider ${sync.provider}`);
  assert(sync.workerOutput?.sourceItem, `${provider} sync missing sourceItem`);
  assert(sync.workerOutput?.normalizedInboxItem, `${provider} sync missing normalizedInboxItem`);
  assert(sync.workerOutput?.auditLog, `${provider} sync missing auditLog`);
  assert(sync.cursor, `${provider} sync missing cursor`);
  trackSyncedInboxItems(sync);
  if (provider === "rss") {
    assert(sync.workerOutput.normalizedInboxItem.subject === "RSS connector pulled a real feed item", "rss sync should use fetched feed item");
  }
  if (provider === "email") {
    assert(sync.workerOutput.normalizedInboxItem.subject === "Email connector pulled a real IMAP message", "email sync should use IMAP FETCH result");
    assert(sync.workerOutput.sourceItem.providerId === "imap-101", `email source item should include fetched IMAP UID, got ${sync.workerOutput.sourceItem.providerId}`);
  }
  if (provider === "lark") {
    assert(sync.workerOutput.normalizedInboxItems?.length === 2, `lark sync should normalize the whole IM batch, got ${sync.workerOutput.normalizedInboxItems?.length}`);
    assert(sync.workerOutput.sourceItems?.length === 2, `lark sync should create source items for the whole IM batch, got ${sync.workerOutput.sourceItems?.length}`);
    assert(sync.run?.itemCount === 2, `lark sync should count two new IM items, got ${sync.run?.itemCount}`);
    assert(sync.workerOutput.normalizedInboxItem.subject === "Lark CLI connector pulled a configured IM message", "lark sync should parse cli output");
    assert(sync.workerOutput.normalizedInboxItems[1].subject === "Second Lark CLI message from the same sync batch", "lark sync should keep the second IM item");
    assert(sync.workerOutput.command?.includes("--format json"), "lark sync should expose the JSON CLI command used for IM sync");
    assert(sync.workerOutput.sourceItem.metadata?.chatId === "oc_eng_oncall", "lark sync should preserve chat id in source item metadata");
    assert(sync.workerOutput.sourceItem.metadata?.messageId === `lark-real-${larkRunToken}-1`, "lark sync should preserve message id in source item metadata");
    assert(sync.workerOutput.sourceItem.metadata?.sender === "Devin", "lark sync should preserve sender in source item metadata");
    const larkDetail = await request(`/api/inbox/${sync.workerOutput.normalizedInboxItem.id}`);
    assert(larkDetail.connectorContext?.chatId === "oc_eng_oncall", "lark detail should expose connector chat id for reply actions");
    assert(larkDetail.connectorContext?.messageId === `lark-real-${larkRunToken}-1`, "lark detail should expose connector message id for reply actions");
    assert(larkDetail.connectorContext?.sender === "Devin", "lark detail should expose sender context");
    assert(larkDetail.connectorContext?.sourceKind === "message", "lark detail should classify synced IM items as messages");
    assert(larkDetail.originalText?.includes("# Message"), "lark detail should preserve a displayable original message payload");
    assert(larkDetail.originalText?.includes("From: Devin"), "lark detail original payload should expose sender context");
    assert(!larkDetail.originalText?.includes("Message ID:"), "lark detail original payload should avoid raw provider ids in the reading surface");
    const larkSecondDetail = await request(`/api/inbox/${sync.workerOutput.normalizedInboxItems[1].id}`);
    assert(larkSecondDetail.connectorContext?.messageId === `lark-real-${larkRunToken}-2`, "lark second detail should expose the second connector message id");
    const larkDuplicate = await request("/api/connectors/lark/sync", { method: "POST" });
    assert(larkDuplicate.run?.itemCount === 0, `duplicate lark IM sync should not create inbox items, got ${larkDuplicate.run?.itemCount}`);
    const larkDuplicateAuditActions = auditActions(larkDuplicate.workerOutput);
    assert(larkDuplicateAuditActions.length > 0, "duplicate lark IM sync should write an audit event");
    assert(larkDuplicateAuditActions.every((action) => action === "connector_sync_duplicate" || action === "connector_sync_empty"), "duplicate lark IM sync should audit duplicate or cursor-skipped items");
    const larkRunStatus = await request("/api/connectors/lark/status");
    assert(Array.isArray(larkRunStatus.recentRuns), "lark status should expose connector run history");
    assert(larkRunStatus.recentRuns[0]?.id === larkDuplicate.run.id, "lark status should show the latest sync run first");
    assert(larkRunStatus.recentRuns[0]?.itemCount === 0, "lark latest run should record duplicate item count");
    assert(larkRunStatus.recentRuns[0]?.status === "succeeded", "lark latest run should record status");
    assert(larkRunStatus.recentRuns[0]?.cursorBefore, "lark latest run should record cursorBefore");
    assert(larkRunStatus.recentRuns[0]?.cursorAfter === larkDuplicate.cursor, "lark latest run should record cursorAfter");
    assert(larkRunStatus.recentRuns[0]?.startedAt && larkRunStatus.recentRuns[0]?.finishedAt, "lark latest run should record timestamps");
  }
}

const larkCalendarSync = await request("/api/connectors/lark/sync", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ kind: "calendar", strict: true })
});
trackSyncedInboxItems(larkCalendarSync);
assert(larkCalendarSync.workerOutput?.sourceItem?.sourceKind === "calendar_event", "lark calendar sync should create a calendar source item");
assert(larkCalendarSync.workerOutput?.normalizedInboxItems?.length === 2, `lark calendar sync should normalize the whole agenda batch, got ${larkCalendarSync.workerOutput?.normalizedInboxItems?.length}`);
assert(larkCalendarSync.workerOutput?.sourceItems?.length === 2, `lark calendar sync should create source items for the whole agenda batch, got ${larkCalendarSync.workerOutput?.sourceItems?.length}`);
assert(larkCalendarSync.run?.itemCount === 2, `lark calendar sync should count two new agenda items, got ${larkCalendarSync.run?.itemCount}`);
assert(larkCalendarSync.workerOutput?.normalizedInboxItem?.subject === "Customer checkpoint", "lark calendar sync should parse agenda output");
assert(larkCalendarSync.workerOutput?.normalizedInboxItems?.[1]?.subject === "Design review", "lark calendar sync should keep the second agenda event");
assert(larkCalendarSync.workerOutput?.command?.includes("--start"), "lark calendar sync should include a start boundary");
assert(larkCalendarSync.workerOutput?.command?.includes("--end"), "lark calendar sync should include an end boundary");
assert(larkCalendarSync.workerOutput?.command?.includes("--format json"), "lark calendar sync should expose the JSON CLI command used for agenda sync");
assert(larkCalendarSync.workerOutput?.sourceItem?.metadata?.eventId === `cal-real-${larkRunToken}-1`, "lark calendar sync should preserve event id in source item metadata");
assert(larkCalendarSync.workerOutput?.sourceItem?.metadata?.start === "2026-06-11T15:00:00+08:00", "lark calendar sync should preserve event start in source item metadata");
const larkCalendarDetail = await request(`/api/inbox/${larkCalendarSync.workerOutput.normalizedInboxItem.id}`);
assert(larkCalendarDetail.connectorContext?.eventId === `cal-real-${larkRunToken}-1`, "lark calendar detail should expose connector event id for calendar actions");
assert(larkCalendarDetail.connectorContext?.start === "2026-06-11T15:00:00+08:00", "lark calendar detail should expose event start context");
assert(larkCalendarDetail.connectorContext?.sourceKind === "calendar_event", "lark calendar detail should classify synced agenda items as calendar events");
assert(larkCalendarDetail.originalText?.includes("Feishu/Lark calendar event"), "lark calendar detail should preserve a displayable event payload");
assert(larkCalendarDetail.originalText?.includes(`Event ID: cal-real-${larkRunToken}-1`), "lark calendar original payload should include the provider event id");
const larkCalendarSecondDetail = await request(`/api/inbox/${larkCalendarSync.workerOutput.normalizedInboxItems[1].id}`);
assert(larkCalendarSecondDetail.connectorContext?.eventId === `cal-real-${larkRunToken}-2`, "lark second calendar detail should expose the second event id");
const larkCalendarDuplicate = await request("/api/connectors/lark/sync", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ kind: "calendar", strict: true })
});
assert(larkCalendarDuplicate.run?.itemCount === 0, `duplicate lark calendar sync should not create inbox items, got ${larkCalendarDuplicate.run?.itemCount}`);
const larkCalendarDuplicateAuditActions = auditActions(larkCalendarDuplicate.workerOutput);
assert(larkCalendarDuplicateAuditActions.length > 0, "duplicate lark calendar sync should write an audit event");
assert(larkCalendarDuplicateAuditActions.every((action) => action === "connector_sync_duplicate" || action === "connector_sync_empty"), "duplicate lark calendar sync should audit duplicate or cursor-skipped events");

const after = await request("/api/inbox");
assert(after.length >= before.length, `inbox should not shrink after active connector syncs: before ${before.length}, after ${after.length}`);
for (const id of syncedInboxItemIds) {
  assert(after.some((item) => item.id === id), `inbox missing synced connector item ${id}`);
}

const blocked = await fetch(`${baseUrl}/api/connector-actions/action-wechat-pending/execute`, { method: "POST" });
assert(blocked.status === 409, `pending action should return 409, got ${blocked.status}`);
const blockedBody = await blocked.json();
assert(blockedBody.error === "Connector is coming soon", "wechat action should be blocked as coming soon");
assert(blockedBody.workerOutput?.auditLog?.action === "external_write_blocked", "blocked action missing audit log");
assert(blockedBody.approval?.status === "pending", "pending WeChat action should create or reuse an approval before any fallback is available");

const wechatFallbackResponse = await fetch(`${baseUrl}/api/connector-actions/action-wechat-approved/execute`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ payload: {
    conversationId: "wxid_target_smoke",
    conversationName: "WeChat Target Smoke",
    text: "Approved WeChat fallback smoke"
  } })
});
assert(wechatFallbackResponse.status === 409, `approved WeChat action should return local fallback while provider is paused, got ${wechatFallbackResponse.status}`);
const wechatFallbackBody = await wechatFallbackResponse.json();
assert(wechatFallbackBody.localFallback?.kind === "wechat_desktop_send", "approved WeChat action should expose a desktop send fallback");
assert(wechatFallbackBody.localFallback?.provider === "wechat", "WeChat fallback should keep provider");
assert(wechatFallbackBody.localFallback?.target?.displayName === "WeChat Target Smoke", "WeChat fallback should preserve human-readable conversation name");
assert(wechatFallbackBody.localFallback?.payload?.text === "Approved WeChat fallback smoke", "WeChat fallback should preserve approved draft text");
assert(wechatFallbackBody.workerOutput?.auditLog?.action === "external_write_blocked", "WeChat fallback response should audit provider write block before local fallback");

const executed = await request("/api/connector-actions/action-lark-low-risk/execute", { method: "POST" });
assert(executed.providerResultId, "lark action missing providerResultId");
assert(executed.status === "executed", `lark action status ${executed.status}`);
assert(executed.executionPlan?.approvalRequired === false, "low-risk lark execution should auto execute after audit");
assert(executed.providerOperation?.operation === "send_message", "lark execution missing provider operation");
assert(executed.providerOperation?.command?.includes(`${larkCliPath} --profile mock im +messages-send`), "lark execution missing configured CLI command contract");
assert(executed.providerOperation?.command?.includes("--as user"), "lark execution command should send as the authenticated user");
assert(!executed.providerOperation?.command?.includes("--format"), "lark IM send command should match real lark-cli and omit unsupported --format");
assert(executed.workerOutput?.auditBefore?.action === "external_write_requested", "approved action missing pre-write audit");
assert(executed.workerOutput?.auditAfter?.action === "external_write", "approved action missing post-write audit");
const larkSend = JSON.parse(await readFile(larkSendLog, "utf8"));
assert(larkSend.args.includes("+messages-send"), "lark execute should invoke the CLI send command");
assert(larkSend.args.includes("--as") && larkSend.args.includes("user"), "lark execute should invoke the CLI as the authenticated user");
assert(larkSend.args.includes("--chat-id") && larkSend.args.includes("oc_eng_oncall"), "lark send should include chat id");
assert(larkSend.args.includes("--text") && larkSend.args.includes("Acknowledged"), "lark send should include text");
assert(!larkSend.args.includes("--format"), "lark execute should omit unsupported IM send --format flag");

const larkCalendarBlocked = await fetch(`${baseUrl}/api/connector-actions/action-lark-calendar-pending/execute`, { method: "POST" });
assert(larkCalendarBlocked.status === 409, `pending lark calendar action should return 409, got ${larkCalendarBlocked.status}`);
const larkCalendarBlockedBody = await larkCalendarBlocked.json();
assert(larkCalendarBlockedBody.executionPlan?.approvalRequired === true, "schedule-impacting lark calendar action should require approval");

const larkCalendarUpdatePrepared = await fetch(`${baseUrl}/api/connector-actions/action-lark-calendar-update-pending/execute`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    payload: {
      eventId: `cal-real-${larkRunToken}-1`,
      summary: "Customer checkpoint moved",
      start: "2026-06-11T15:15:00+08:00",
      end: "2026-06-11T15:45:00+08:00",
      description: "Prepared from the synced Lark calendar item"
    }
  })
});
assert(larkCalendarUpdatePrepared.status === 409, `pending lark calendar update should return 409, got ${larkCalendarUpdatePrepared.status}`);
const larkCalendarUpdatePreparedBody = await larkCalendarUpdatePrepared.json();
assert(larkCalendarUpdatePreparedBody.executionPlan?.approvalRequired === true, "prepared lark calendar update should require approval before provider write");
assert(larkCalendarUpdatePreparedBody.providerOperation?.operation === "calendar_update", "prepared lark calendar update should expose calendar_update operation");
assert(larkCalendarUpdatePreparedBody.providerOperation?.payload?.eventId === `cal-real-${larkRunToken}-1`, "prepared lark calendar update should use the synced event id");
assert(larkCalendarUpdatePreparedBody.providerOperation?.payload?.start === "2026-06-11T15:15:00+08:00", "prepared lark calendar update should use the proposed start");
assert(larkCalendarUpdatePreparedBody.workerOutput?.auditLog?.action === "external_write_blocked", "prepared lark calendar update should audit before blocking provider write");
assert(larkCalendarUpdatePreparedBody.approval?.status === "pending", "prepared lark calendar update should create a pending approval");
assert(larkCalendarUpdatePreparedBody.approval?.actionId === "action-lark-calendar-update-pending", "prepared lark calendar update approval should point at the connector action");
const larkCalendarUpdateApproved = await request(`/api/approvals/${larkCalendarUpdatePreparedBody.approval.id}/approve`, { method: "POST" });
assert(larkCalendarUpdateApproved.status === "approved", "lark calendar update approval should be approvable");
const larkCalendarUpdateAfterApproval = await request("/api/connector-actions/action-lark-calendar-update-pending/execute", { method: "POST" });
assert(larkCalendarUpdateAfterApproval.status === "executed", "approved prepared lark calendar update should execute");
assert(larkCalendarUpdateAfterApproval.providerOperation?.payload?.eventId === `cal-real-${larkRunToken}-1`, "approved prepared lark calendar update should keep the synced event id");
const larkCalendarPreparedUpdate = JSON.parse(await readFile(larkCalendarUpdateLog, "utf8"));
assert(larkCalendarPreparedUpdate.args.includes("--event-id") && larkCalendarPreparedUpdate.args.includes(`cal-real-${larkRunToken}-1`), "approved prepared lark calendar update should invoke lark-cli with the synced event id");
assert(larkCalendarPreparedUpdate.args.includes("--start") && larkCalendarPreparedUpdate.args.includes("2026-06-11T15:15:00+08:00"), "approved prepared lark calendar update should invoke lark-cli with the proposed start");

const larkCalendarExecuted = await request("/api/connector-actions/action-lark-calendar-approved/execute", { method: "POST" });
assert(larkCalendarExecuted.providerOperation?.operation === "calendar_create", "lark calendar action missing calendar_create operation");
assert(larkCalendarExecuted.executionPlan?.approvalRequired === true, "approved schedule-impacting lark calendar action should still be classified approval-required");
const larkCalendarCreate = JSON.parse(await readFile(larkCalendarCreateLog, "utf8"));
assert(larkCalendarCreate.args.includes("+create"), "lark calendar execute should invoke the CLI create command");
assert(larkCalendarCreate.args.includes("--summary") && larkCalendarCreate.args.includes("Customer renewal review"), "lark calendar create should include summary");
assert(larkCalendarCreate.args.includes("--start") && larkCalendarCreate.args.includes("2026-06-12T10:00:00+08:00"), "lark calendar create should include start");

const larkCalendarUpdateExecuted = await request("/api/connector-actions/action-lark-calendar-update-approved/execute", { method: "POST" });
assert(larkCalendarUpdateExecuted.providerOperation?.operation === "calendar_update", "lark calendar update action missing calendar_update operation");
assert(larkCalendarUpdateExecuted.executionPlan?.approvalRequired === true, "approved schedule-impacting lark calendar update should be classified approval-required");
const larkCalendarUpdate = JSON.parse(await readFile(larkCalendarUpdateLog, "utf8"));
assert(larkCalendarUpdate.args.includes("+update"), "lark calendar update should invoke the CLI update command");
assert(larkCalendarUpdate.args.includes("--event-id") && larkCalendarUpdate.args.includes("calendar_evt_1"), "lark calendar update should include event id");
assert(larkCalendarUpdate.args.includes("--summary") && larkCalendarUpdate.args.includes("Customer renewal review updated"), "lark calendar update should include summary");

const emailExecuted = await request("/api/connector-actions/action-email-low-risk/execute", { method: "POST" });
assert(emailExecuted.providerOperation?.operation === "smtp_send", "email execution missing SMTP send contract");
assert(emailExecuted.executionPlan?.approvalRequired === false, "low-risk email execution should auto execute after audit");
assert(smtpTranscript.includes("STARTTLS"), "smtp send should upgrade with STARTTLS before sending");
assert(smtpTranscript.includes("MAIL FROM:<maya@example.com>"), "smtp send should use configured sender");
assert(smtpTranscript.includes("RCPT TO:<sergei@example.com>"), "smtp send should address recipient");
assert(smtpTranscript.includes("Subject: Scheduling"), "smtp send should include subject");
assert(smtpTranscript.includes("Here are three slots."), "smtp send should include body");

const activity = await request("/api/activity");
const beforeAuditIndex = activity.findIndex((entry) => entry.id === executed.workerOutput.auditBefore.id);
const afterAuditIndex = activity.findIndex((entry) => entry.id === executed.workerOutput.auditAfter.id);
assert(beforeAuditIndex >= 0, "activity missing pre-write audit");
assert(afterAuditIndex >= 0, "activity missing post-write audit");
assert(afterAuditIndex < beforeAuditIndex, "post-write audit should be newer than pre-write audit in activity log");

console.log("connector worker smoke passed");
} finally {
  await archiveSyncedInboxItems();
  await restoreLocalConnectorConfig();
  await new Promise((resolve) => fixtureServer.close(resolve));
  await new Promise((resolve) => imapServer.close(resolve));
  await new Promise((resolve) => smtpServer.close(resolve));
  await rm(tmp, { recursive: true, force: true });
}
