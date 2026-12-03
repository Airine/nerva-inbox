import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const baseUrl = process.env.NERVA_BASE_URL ?? "http://localhost:3100";

async function request(path, init, expectedStatus = 200) {
  const response = await fetch(`${baseUrl}${path}`, init);
  const body = await response.json().catch(() => undefined);
  if (response.status !== expectedStatus) {
    throw new Error(`${path} returned ${response.status}, expected ${expectedStatus}: ${JSON.stringify(body)}`);
  }
  return body;
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const tmp = await mkdtemp(join(tmpdir(), "nerva-lark-mail-"));
const larkCliPath = join(tmp, "lark-cli");
const larkMailFailCliPath = join(tmp, "lark-cli-mail-fail");
const larkWrongAuthCliPath = join(tmp, "lark-cli-wrong-auth");
const mailRunToken = Date.now().toString(36);
const mailbox = "ops@example.com";
const mailReadScope = "mail:user_mailbox.message:readonly mail:user_mailbox.message.address:read mail:user_mailbox.message.subject:read mail:user_mailbox.message.body:read";

try {
  await writeFile(larkMailFailCliPath, `#!/usr/bin/env node
const args = process.argv.slice(2);
if (args.includes("--version")) {
  console.log("lark-cli mock 1.0.0");
  process.exit(0);
}
if (args.includes("mail") && args.includes("--help")) {
  console.error("missing required scope: ${mailReadScope}");
  process.exit(1);
}
console.log(JSON.stringify({ ok: true, args }));
`, "utf8");
  await chmod(larkMailFailCliPath, 0o755);

  const blockedConnect = await request("/api/connectors/email/connect", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ mode: "lark_mail", cliPath: larkMailFailCliPath })
  });
  assert(blockedConnect.account?.status === "connected", "blocked lark_mail connect should still mark Email account configured");
  const blockedStatus = await request("/api/connectors/email/status");
  assert(blockedStatus.status === "connected", "blocked lark_mail status should be connected with blocked readiness");
  assert(blockedStatus.setup?.setupType === "local_cli_mail", "lark_mail setup should use local_cli_mail setup type");
  assert(blockedStatus.configSummary?.mode === "lark_mail", "lark_mail status should keep lark_mail mode");
  assert(blockedStatus.configSummary?.larkMailCliPath === larkMailFailCliPath, "lark_mail status should expose configured cli path");
  assert(blockedStatus.readiness?.larkMail?.status === "blocked", "lark_mail readiness should be blocked when mail capability check fails");
  assert(blockedStatus.readiness?.larkMail?.command === `${larkMailFailCliPath} mail --help`, "lark_mail readiness should expose mail capability command");
  assert(blockedStatus.readiness?.larkMail?.reason?.includes("mail:user_mailbox.message:readonly"), "lark_mail readiness should surface the mail scope error");
  assert(blockedStatus.readiness?.larkMail?.authAction?.provider === "lark", "blocked lark_mail readiness should expose a frontend auth action");
  assert(blockedStatus.readiness?.larkMail?.authAction?.scopeKind === "mail_read", "blocked lark_mail readiness should request mail read auth");
  assert(blockedStatus.readiness?.larkMail?.authAction?.endpoint === "/api/connectors/lark/auth", "blocked lark_mail readiness should expose the lark auth endpoint");

  await writeFile(larkCliPath, `#!/usr/bin/env node
const args = process.argv.slice(2);
if (args.includes("--version")) {
  console.log("lark-cli mock 1.0.0");
  process.exit(0);
}
if (args.includes("auth") && args.includes("login") && args.includes("--no-wait")) {
  console.log(JSON.stringify({ device_code: "device_mail_1", expires_in: 600, verification_url: "https://accounts.feishu.cn/oauth/v1/device/verify?user_code=MAIL-1234" }));
  process.exit(0);
}
if (args.includes("auth") && args.includes("login") && args.includes("--device-code")) {
  console.log(JSON.stringify({ ok: true }));
  process.exit(0);
}
if (args.includes("mail") && args.includes("--help")) {
  console.log("Email, draft, folder, and contacts management");
  process.exit(0);
}
if (args.includes("mail") && args.includes("+triage")) {
  if (!args.includes("--mailbox") || args[args.indexOf("--mailbox") + 1] !== "${mailbox}") {
    console.error("mail triage missing configured mailbox");
    process.exit(7);
  }
  console.log(JSON.stringify({ messages: [
    { message_id: "mail_msg_${mailRunToken}_1", from: "li@example.com", subject: "Feishu Mail update" },
    { message_id: "mail_msg_${mailRunToken}_2", from: "mei@example.com", subject: "Second Feishu Mail update" }
  ] }));
  process.exit(0);
}
if (args.includes("mail") && args.includes("+message")) {
  if (!args.includes("--mailbox") || args[args.indexOf("--mailbox") + 1] !== "${mailbox}") {
    console.error("mail message missing configured mailbox");
    process.exit(8);
  }
  const messageId = args[args.indexOf("--message-id") + 1];
  if (messageId === "mail_msg_${mailRunToken}_2") {
    console.log(JSON.stringify({ message_id: messageId, from: "mei@example.com", subject: "Second Feishu Mail update", text: "This also came from lark-cli mail." }));
    process.exit(0);
  }
  console.log(JSON.stringify({ message_id: messageId || "mail_msg_${mailRunToken}_1", from: "li@example.com", subject: "Feishu Mail update", text: "This came from lark-cli mail." }));
  process.exit(0);
}
console.log(JSON.stringify({ ok: true, args }));
`, "utf8");
  await chmod(larkCliPath, 0o755);

  await writeFile(larkWrongAuthCliPath, `#!/usr/bin/env node
const args = process.argv.slice(2);
if (args.includes("--version")) {
  console.log("wrong lark-cli mock 1.0.0");
  process.exit(0);
}
if (args.includes("auth") && args.includes("login") && args.includes("--scope") && args.includes("${mailReadScope}")) {
  console.error("wrong lark connector cli path should not handle mail auth");
  process.exit(9);
}
if (args.includes("auth") && args.includes("login") && args.includes("--no-wait")) {
  console.log(JSON.stringify({ device_code: "device_calendar_1", expires_in: 600, verification_url: "https://accounts.feishu.cn/oauth/v1/device/verify?user_code=CAL-1234" }));
  process.exit(0);
}
if (args.includes("auth") && args.includes("login") && args.includes("--device-code")) {
  console.log(JSON.stringify({ ok: true }));
  process.exit(0);
}
console.log(JSON.stringify({ ok: true, args }));
`, "utf8");
  await chmod(larkWrongAuthCliPath, 0o755);

  const readyConnect = await request("/api/connectors/email/connect", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ mode: "lark_mail", cliPath: larkCliPath, mailbox })
  });
  assert(readyConnect.account?.status === "connected", "lark_mail connect should mark Email account connected");
  assert(readyConnect.mailbox === mailbox, "lark_mail connect should echo configured mailbox");
  const readyStatus = await request("/api/connectors/email/status");
  assert(readyStatus.status === "connected", "lark_mail status should be connected when configured");
  assert(readyStatus.setup?.mailbox === mailbox, "lark_mail setup should expose configured mailbox");
  assert(readyStatus.configSummary?.larkMailMailbox === mailbox, "lark_mail status should expose configured mailbox");
  assert(readyStatus.readiness?.larkMail?.status === "ready", "lark_mail readiness should be ready when mail capability check succeeds");
  assert(readyStatus.readiness?.larkMail?.command === `${larkCliPath} mail --help`, "ready lark_mail status should expose the mail capability command");

  const larkMailTest = await request("/api/connectors/email/test", { method: "POST" });
  assert(larkMailTest.larkMail?.available === true, "email lark_mail test should report mail capability");
  assert(larkMailTest.larkMail?.command === `${larkCliPath} mail --help`, "email lark_mail test should expose mail capability command");

  await request("/api/connectors/lark/connect", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ cliPath: larkWrongAuthCliPath, profile: "wrong-profile", chatId: "" })
  });
  const larkCalendarAuth = await request("/api/connectors/lark/auth", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ scopeKind: "calendar_write" })
  });
  assert(larkCalendarAuth.scope.includes("calendar:calendar.event:create"), "lark calendar auth should establish a Lark connector auth session");
  assert(larkCalendarAuth.scope.includes("calendar:calendar.event:read"), "lark calendar write auth should include calendar read scope");
  const larkMailAuth = await request("/api/connectors/lark/auth", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ scopeKind: "mail_read" })
  });
  assert(larkMailAuth.scope === mailReadScope, "lark_mail auth should request Feishu Mail user mailbox read scopes");
  assert(larkMailAuth.command === `${larkCliPath} auth login --scope ${mailReadScope} --no-wait --json`, "lark_mail auth should use the Email lark_mail cli path");
  assert(larkMailAuth.completionCommand === `${larkCliPath} auth login --device-code device_mail_1`, "lark_mail auth completion should use the Email lark_mail cli path");
  assert(!larkMailAuth.command.includes("--profile wrong-profile"), "lark_mail auth should not inherit the Lark connector profile");
  const larkMailAuthStatus = await request("/api/connectors/email/status");
  assert(larkMailAuthStatus.authSession?.scope === mailReadScope, "email lark_mail status should expose the latest mail auth session");
  assert(larkMailAuthStatus.authSession?.command === larkMailAuth.command, "email lark_mail auth session should expose the mail auth command");
  const larkStatusAfterMailAuth = await request("/api/connectors/lark/status");
  assert(larkStatusAfterMailAuth.authSession?.scope !== mailReadScope, "lark status should not expose Feishu Mail auth sessions");
  assert(larkStatusAfterMailAuth.authSession?.sessionId === larkCalendarAuth.sessionId, "lark status should keep the latest Lark connector auth session after Feishu Mail auth starts");

  const larkMailSync = await request("/api/connectors/email/sync", { method: "POST" });
  assert(larkMailSync.run?.itemCount === 2, `lark_mail sync should create two inbox items, got ${larkMailSync.run?.itemCount}`);
  assert(larkMailSync.workerOutput?.normalizedInboxItems?.length === 2, `lark_mail sync should normalize the whole mail batch, got ${larkMailSync.workerOutput?.normalizedInboxItems?.length}`);
  assert(larkMailSync.workerOutput?.sourceItems?.length === 2, `lark_mail sync should create source items for the whole mail batch, got ${larkMailSync.workerOutput?.sourceItems?.length}`);
  assert(larkMailSync.workerOutput?.normalizedInboxItem?.subject === "Feishu Mail update", "lark_mail sync should create email inbox item");
  assert(larkMailSync.workerOutput?.normalizedInboxItems?.[1]?.subject === "Second Feishu Mail update", "lark_mail sync should keep the second mail item");
  assert(larkMailSync.workerOutput?.sourceItem?.providerId === `mail_msg_${mailRunToken}_1`, "lark_mail sync should preserve the Feishu Mail message id");
  assert(larkMailSync.workerOutput?.command?.includes("mail +triage --mailbox ops@example.com --format json"), "lark_mail sync should expose the configured mailbox in the triage command");
  assert(larkMailSync.workerOutput?.sourceItem?.metadata?.mailbox === mailbox, "lark_mail source item should preserve configured mailbox");
  assert(larkMailSync.workerOutput?.normalizedInboxItem?.connectorContext?.mailMessageId === `mail_msg_${mailRunToken}_1`, "lark_mail inbox item should expose mail message id context");
  assert(larkMailSync.workerOutput?.normalizedInboxItem?.connectorContext?.from === "li@example.com", "lark_mail inbox item should expose sender context");
  assert(larkMailSync.workerOutput?.normalizedInboxItem?.connectorContext?.mailbox === mailbox, "lark_mail inbox item should expose mailbox context");

  const larkMailDetail = await request(`/api/inbox/${larkMailSync.workerOutput.normalizedInboxItem.id}`);
  assert(larkMailDetail.connectorContext?.mailMessageId === `mail_msg_${mailRunToken}_1`, "lark_mail detail should expose mail message id context");
  assert(larkMailDetail.connectorContext?.source === "lark_mail", "lark_mail detail should expose lark_mail source context");
  const larkMailSecondDetail = await request(`/api/inbox/${larkMailSync.workerOutput.normalizedInboxItems[1].id}`);
  assert(larkMailSecondDetail.connectorContext?.mailMessageId === `mail_msg_${mailRunToken}_2`, "lark_mail second detail should expose second mail message id context");
  assert(larkMailSecondDetail.connectorContext?.from === "mei@example.com", "lark_mail second detail should expose second sender context");

  const larkMailDuplicate = await request("/api/connectors/email/sync", { method: "POST" });
  assert(larkMailDuplicate.run?.itemCount === 0, `duplicate lark_mail sync should not create inbox items, got ${larkMailDuplicate.run?.itemCount}`);
  assert(larkMailDuplicate.workerOutput?.auditLogs?.every((entry) => entry.action === "connector_sync_duplicate"), "duplicate lark_mail sync should audit duplicate items");
} finally {
  await rm(tmp, { recursive: true, force: true });
}

console.log("lark mail smoke passed");
