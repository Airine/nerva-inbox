import { readFile } from "node:fs/promises";

await loadEnvFiles([".env.real", ".env.local"]);

const baseUrl = process.env.NERVA_BASE_URL ?? "http://localhost:3100";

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

async function connect(provider, body) {
  return request(`/api/connectors/${provider}/connect`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body)
  });
}

const results = [];
const strict = process.env.NERVA_REAL_CONNECTORS_STRICT === "true";

const rssUrl = process.env.NERVA_RSS_URL || "https://hnrss.org/frontpage";
await connect("rss", { feeds: [{ url: rssUrl, title: "real-smoke" }] });
const rssSync = await request("/api/connectors/rss/sync", { method: "POST" });
assert(rssSync.workerOutput?.normalizedInboxItem?.source === "rss", "RSS real sync did not create an RSS inbox item");
results.push({ provider: "rss", status: "synced", itemId: rssSync.workerOutput.normalizedInboxItem.id });

const larkCliPath = process.env.NERVA_LARK_CLI_PATH || "lark-cli";
let larkDoctorOk = false;
try {
  const doctor = await new Promise((resolve) => {
    const child = import("node:child_process").then(({ execFile }) => {
      execFile(larkCliPath, ["doctor"], { timeout: 8_000 }, (_error, stdout, stderr) => resolve(`${stdout}${stderr}`));
    });
    void child;
  });
  larkDoctorOk = /"ok"\s*:\s*true/.test(String(doctor));
} catch {
  larkDoctorOk = false;
}

if (process.env.NERVA_LARK_CHAT_ID || larkDoctorOk) {
  await connect("lark", {
    cliPath: larkCliPath,
    profile: process.env.NERVA_LARK_PROFILE || "",
    chatId: process.env.NERVA_LARK_CHAT_ID || ""
  });
  const larkTest = await request("/api/connectors/lark/test", { method: "POST" });
  assert(larkTest.bridge?.cliInstalled === true, "lark-cli is not available or not authenticated");
  const larkSync = await request("/api/connectors/lark/sync", { method: "POST" });
  assert(larkSync.workerOutput?.normalizedInboxItem?.source === "lark", "Lark real sync did not create a Lark inbox item");
  results.push({ provider: "lark", status: "synced", mode: process.env.NERVA_LARK_CHAT_ID ? "chat" : "search", itemId: larkSync.workerOutput.normalizedInboxItem.id });
  const larkCalendar = await fetch(`${baseUrl}/api/connectors/lark/sync`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ kind: "calendar", strict: true })
  });
  const larkCalendarBody = await larkCalendar.json().catch(() => undefined);
  if (larkCalendar.ok) {
    if (larkCalendarBody.run?.itemCount === 0) {
      assert(larkCalendarBody.workerOutput?.auditLog?.action === "connector_sync_empty", "Lark calendar empty sync missing audit log");
      results.push({ provider: "lark-calendar", status: "synced_empty" });
    } else {
      assert(larkCalendarBody.workerOutput?.sourceItem?.sourceKind === "calendar_event", "Lark calendar sync did not create a calendar event");
      results.push({ provider: "lark-calendar", status: "synced", itemId: larkCalendarBody.workerOutput.normalizedInboxItem.id });
    }
    if (process.env.NERVA_LARK_REAL_CALENDAR_CREATE === "true") {
      const larkCalendarCreate = await request("/api/connector-actions/action-lark-calendar-approved/execute", { method: "POST" });
      assert(larkCalendarCreate.providerOperation?.operation === "calendar_create", "Lark calendar create did not use calendar_create operation");
      assert(larkCalendarCreate.workerOutput?.auditBefore?.action === "external_write_requested", "Lark calendar create missing pre-write audit");
      assert(larkCalendarCreate.workerOutput?.auditAfter?.action === "external_write", "Lark calendar create missing post-write audit");
      results.push({ provider: "lark-calendar", status: "created", resultId: larkCalendarCreate.providerResultId });
    }
  } else if (JSON.stringify(larkCalendarBody).includes("calendar:calendar.event:read") || JSON.stringify(larkCalendarBody).includes("missing_scope")) {
    results.push({ provider: "lark-calendar", status: "skipped", reason: "missing calendar:calendar.event:read scope" });
  } else {
    throw new Error(`Lark calendar sync failed: ${JSON.stringify(larkCalendarBody)}`);
  }
} else {
  results.push({ provider: "lark", status: "skipped", reason: "lark-cli doctor did not pass; set NERVA_LARK_CHAT_ID after login to run real chat sync" });
}

if (process.env.NERVA_EMAIL_IMAP_HOST && process.env.NERVA_EMAIL_SMTP_HOST) {
  await connect("email", {
    account: process.env.NERVA_EMAIL_ACCOUNT,
    imapHost: process.env.NERVA_EMAIL_IMAP_HOST,
    imapPort: Number(process.env.NERVA_EMAIL_IMAP_PORT || 993),
    imapUser: process.env.NERVA_EMAIL_IMAP_USER || process.env.NERVA_EMAIL_ACCOUNT,
    imapPassword: process.env.NERVA_EMAIL_IMAP_PASSWORD,
    imapSecure: process.env.NERVA_EMAIL_IMAP_SECURE !== "false",
    smtpHost: process.env.NERVA_EMAIL_SMTP_HOST,
    smtpPort: Number(process.env.NERVA_EMAIL_SMTP_PORT || 587),
    smtpUser: process.env.NERVA_EMAIL_SMTP_USER || process.env.NERVA_EMAIL_ACCOUNT,
    smtpPassword: process.env.NERVA_EMAIL_SMTP_PASSWORD,
    smtpFrom: process.env.NERVA_EMAIL_SMTP_FROM || process.env.NERVA_EMAIL_ACCOUNT,
    smtpSecure: process.env.NERVA_EMAIL_SMTP_SECURE === "true",
    smtpStartTls: process.env.NERVA_EMAIL_SMTP_STARTTLS !== "false" && process.env.NERVA_EMAIL_SMTP_SECURE !== "true"
  });
  const emailTest = await request("/api/connectors/email/test", { method: "POST" });
  assert(emailTest.health?.imapReachable === true, "Email IMAP host is not reachable");
  assert(emailTest.health?.smtpReachable === true, "Email SMTP host is not reachable");
  if (process.env.NERVA_EMAIL_SMTP_STARTTLS !== "false" && process.env.NERVA_EMAIL_SMTP_SECURE !== "true") {
    assert(emailTest.health?.smtpStartTlsAdvertised === true, "Email SMTP host does not advertise STARTTLS");
  }
  const emailSync = await request("/api/connectors/email/sync", { method: "POST" });
  assert(emailSync.workerOutput?.normalizedInboxItem?.source === "email", "Email real sync did not create an Email inbox item");
  results.push({ provider: "email", status: "synced", itemId: emailSync.workerOutput.normalizedInboxItem.id });
  if (process.env.NERVA_EMAIL_REAL_SEND_TO) {
    const emailSend = await request("/api/connector-actions/action-email-low-risk/execute", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        payload: {
          to: process.env.NERVA_EMAIL_REAL_SEND_TO,
          subject: process.env.NERVA_EMAIL_REAL_SEND_SUBJECT || "Nerva real connector smoke",
          text: process.env.NERVA_EMAIL_REAL_SEND_TEXT || "Nerva real connector smoke verified SMTP send."
        }
      })
    });
    assert(emailSend.providerResultId, "Email real send did not return a provider result id");
    assert(emailSend.workerOutput?.auditBefore?.action === "external_write_requested", "Email real send missing pre-write audit");
    assert(emailSend.workerOutput?.auditAfter?.action === "external_write", "Email real send missing post-write audit");
    results.push({ provider: "email", status: "sent", to: process.env.NERVA_EMAIL_REAL_SEND_TO, resultId: emailSend.providerResultId });
  }
} else {
  results.push({ provider: "email", status: "skipped", reason: "set NERVA_EMAIL_* env vars to run real IMAP/SMTP" });
}

const skipped = results.filter((result) => result.status === "skipped");
if (strict && skipped.length) {
  console.error(`Strict real connector smoke failed; skipped providers: ${skipped.map((result) => `${result.provider} (${result.reason})`).join(", ")}`);
  for (const result of skipped) {
    console.error(remediationFor(result));
  }
  console.log(JSON.stringify({ ok: false, strict, results }, null, 2));
  process.exitCode = 1;
} else {
  console.log(JSON.stringify({ ok: true, strict, results }, null, 2));
}

function remediationFor(result) {
  if (result.provider === "lark-calendar") {
    return 'Remediation lark-calendar: open Nerva and click "Authorize in Feishu" on the Feishu/Lark connector to grant calendar read/create/update access. CLI fallback: `lark-cli auth login --scope "calendar:calendar.event:read calendar:calendar.event:create calendar:calendar.event:update"`. Leave `NERVA_LARK_REAL_CALENDAR_CREATE=false` until you intentionally want a real create/update smoke.';
  }
  if (result.provider === "lark") {
    return "Remediation lark: run `lark-cli doctor`, then set `NERVA_LARK_CLI_PATH` and optionally `NERVA_LARK_CHAT_ID`.";
  }
  if (result.provider === "email") {
    return "Remediation email: run `npm run configure:email-real` from `examples/nerva-inbox/web` to write `.env.real`; for Gmail use an app password. Required keys include `NERVA_EMAIL_ACCOUNT`, IMAP host/user/password, and SMTP host/user/password/from.";
  }
  return `Remediation ${result.provider}: resolve skipped status (${result.reason}).`;
}

async function loadEnvFiles(paths) {
  for (const path of paths) {
    let content;
    try {
      content = await readFile(new URL(`../${path}`, import.meta.url), "utf8");
    } catch {
      continue;
    }
    for (const line of content.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const index = trimmed.indexOf("=");
      if (index <= 0) continue;
      const key = trimmed.slice(0, index).trim();
      const value = unquoteEnvValue(trimmed.slice(index + 1).trim());
      if (!(key in process.env)) process.env[key] = value;
    }
  }
}

function unquoteEnvValue(value) {
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
    return value.slice(1, -1);
  }
  return value;
}
