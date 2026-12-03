import { readFile } from "node:fs/promises";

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

const connectors = await request("/api/connectors");
const ids = connectors.map((connector) => connector.id);
assert(JSON.stringify(ids) === JSON.stringify(["email", "lark", "rss", "wechat"]), `unexpected connector priority order: ${ids.join(",")}`);
assert(connectors.find((connector) => connector.id === "wechat")?.status === "coming_soon", "wechat should be marked coming soon");

const expected = {
  wechat: { setupType: "coming_soon", availability: "coming_soon", disabled: true },
  lark: { setupType: "local_cli" },
  rss: { setupType: "feed_config", readOnly: true },
  email: { setupType: "email_config", supportsProvider: "gmail" }
};

for (const [provider, checks] of Object.entries(expected)) {
  const result = await request(`/api/connectors/${provider}/connect`, {
    method: "POST",
    ...(provider === "lark"
      ? { headers: { "content-type": "application/json" }, body: JSON.stringify({ cliPath: "lark-cli", profile: "", chatId: "" }) }
      : {})
  });
  for (const [key, value] of Object.entries(checks)) {
    assert(result[key] === value, `${provider}.${key} expected ${value}, got ${result[key]}`);
  }
  if (provider === "wechat") {
    assert(!result.qrCode, "wechat coming soon connect should not expose QR setup");
    assert(!result.configFields, "wechat coming soon connect should not expose WTAPI config fields");
    assert(result.nextAction === "wait_for_managed_wechat_proxy", `unexpected wechat next action ${result.nextAction}`);
  }
  if (provider === "lark") {
    assert(result.capabilityCheck?.endsWith(" --version"), "lark missing version capability check");
    assert(result.commands?.sendMessage?.includes("im +messages-send"), "lark missing send command");
    assert(result.commands?.replyMessage?.includes("im +messages-reply"), "lark missing reply command");
    assert(!result.commands?.sendMessage?.includes("--format"), "lark IM send command should not expose unsupported --format flag");
    assert(!result.commands?.replyMessage?.includes("--format"), "lark IM reply command should not expose unsupported --format flag");
    assert(result.commands?.calendarAgenda?.includes("calendar +agenda"), "lark missing agenda command");
    assert(result.commands?.imSync?.includes("im +messages-search"), "lark missing default IM sync command");
    assert(result.commands?.messagesSearch?.includes("im +messages-search"), "lark missing messages-search command");
    assert(result.commands?.chatMessagesList?.includes("im +chat-messages-list"), "lark missing chat-messages-list command");
  }
  assert(result.account?.id === provider, `${provider} did not include matching connector account`);
}

await request("/api/connectors/lark/connect", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ cliPath: "/definitely/missing/lark-cli" })
});
const larkStatus = await request("/api/connectors/lark/status");
assert(larkStatus.readiness?.im?.status === "blocked", "lark status should expose blocked IM readiness when cli is missing");
assert(larkStatus.readiness?.calendar?.status === "blocked", "lark status should expose blocked Calendar readiness when cli is missing");
assert(larkStatus.readiness?.calendarWrite?.status === "blocked", "lark status should expose blocked Calendar write readiness when cli is missing");
assert(
  larkStatus.readiness?.calendar?.remediation?.includes("calendar:calendar.event:read") &&
    larkStatus.readiness?.calendarWrite?.remediation?.includes("calendar:calendar.event:create calendar:calendar.event:update"),
  "lark calendar readiness should include scope remediation"
);

await request("/api/connectors/email/connect", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    account: "",
    imapHost: "",
    imapUser: "",
    imapPassword: "",
    smtpHost: "",
    smtpUser: "",
    smtpPassword: "",
    smtpFrom: ""
  })
});
const resetEmailStatus = await request("/api/connectors/email/status");
assert(resetEmailStatus.readiness?.imap?.status === "blocked", "email status should expose blocked IMAP readiness without config");
assert(resetEmailStatus.readiness?.smtp?.status === "blocked", "email status should expose blocked SMTP readiness without config");
assert(
  resetEmailStatus.readiness?.imap?.missing?.includes("NERVA_EMAIL_IMAP_HOST") &&
    resetEmailStatus.readiness?.smtp?.missing?.includes("NERVA_EMAIL_SMTP_HOST"),
  "email readiness should expose missing IMAP/SMTP config"
);
assert(
  resetEmailStatus.readiness?.imap?.remediation?.includes("npm run configure:email-real") &&
    resetEmailStatus.readiness?.smtp?.remediation?.includes("npm run configure:email-real"),
  "email readiness should point to the local Email configuration helper"
);
await request("/api/connectors/lark/connect", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ cliPath: "lark-cli" })
});

const prototypeClient = await readFile(new URL("../app/prototype-client.jsx", import.meta.url), "utf8");
assert(prototypeClient.includes('kind:"calendar"') || prototypeClient.includes('kind: "calendar"'), "UI should expose Lark calendar strict sync");
assert(prototypeClient.includes("Calendar"), "UI should label the Lark calendar sync action");
assert(prototypeClient.includes("readiness"), "UI should render connector readiness from status API");

console.log("connector smoke passed");
