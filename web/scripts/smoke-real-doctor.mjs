import { execFile } from "node:child_process";
import http from "node:http";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const server = http.createServer((_request, response) => {
  response.writeHead(200, { "content-type": "application/rss+xml" });
  response.end(`<?xml version="1.0"?><rss version="2.0"><channel><title>Nerva smoke</title><item><title>Ready</title><guid>ready-1</guid></item></channel></rss>`);
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const address = server.address();
const rssUrl = `http://127.0.0.1:${address.port}/feed.xml`;

let stdout;
try {
  ({ stdout } = await execFileAsync("node", ["scripts/doctor-real-connectors.mjs"], {
    cwd: new URL("..", import.meta.url),
    env: {
      ...process.env,
      NERVA_RSS_URL: rssUrl,
      NERVA_LARK_CLI_PATH: "/definitely/missing/lark-cli",
      NERVA_EMAIL_ACCOUNT: "",
      NERVA_EMAIL_IMAP_HOST: "",
      NERVA_EMAIL_SMTP_HOST: ""
    },
    timeout: 15_000
  }));
} finally {
  server.close();
}

const report = JSON.parse(stdout);
assert(report.ok === false, "doctor should be false when required real connector readiness is missing");
assert(report.connectors.rss.status === "ready", "RSS should be ready with the default real feed");
assert(report.connectors.lark.status === "blocked", "Lark should be blocked when lark-cli is missing");
assert(report.connectors.email.status === "blocked", "Email should be blocked when IMAP/SMTP env is missing");
assert(
  report.connectors.lark.remediation.includes("lark-cli doctor"),
  "Lark remediation should point to lark-cli doctor"
);
assert(
  report.connectors.larkCalendarRead?.remediation.includes("calendar:calendar.event:read") &&
    report.connectors.larkCalendarWrite?.remediation.includes("calendar:calendar.event:create calendar:calendar.event:update"),
  "Lark calendar remediation should include required calendar scopes"
);
assert(
  report.connectors.larkCalendarRead?.remediation.includes("Authorize in Feishu") &&
    report.connectors.larkCalendarWrite?.remediation.includes("Authorize in Feishu"),
  "Lark calendar remediation should prefer the Nerva frontend authorization CTA"
);
assert(
  report.connectors.larkCalendarWrite?.remediation.includes("CLI fallback"),
  "Lark calendar remediation should keep CLI auth as a fallback, not the primary path"
);
assert(
  report.connectors.email.missing.includes("NERVA_EMAIL_IMAP_HOST") &&
    report.connectors.email.missing.includes("NERVA_EMAIL_SMTP_HOST"),
  "Email doctor should report missing IMAP/SMTP host env vars"
);
assert(
  report.connectors.email.remediation.includes("npm run configure:email-real"),
  "Email doctor should point to the local Email configuration helper"
);

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
