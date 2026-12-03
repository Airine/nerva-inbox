import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import net from "node:net";
import tls from "node:tls";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

await loadEnvFiles([".env.real", ".env.local"]);

const report = {
  ok: false,
  generatedAt: new Date().toISOString(),
  connectors: {
    rss: await checkRss(),
    lark: await checkLarkCli(),
    larkCalendarRead: { status: "blocked", reason: "lark-cli check did not run" },
    larkCalendarWrite: { status: "blocked", reason: "lark-cli check did not run" },
    email: await checkEmail()
  }
};

report.connectors.larkCalendarRead = await checkLarkCalendarRead(report.connectors.lark);
report.connectors.larkCalendarWrite = await checkLarkCalendarWrite(report.connectors.lark);
report.ok = Object.values(report.connectors).every((connector) => connector.status === "ready");

process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);

async function checkRss() {
  const url = process.env.NERVA_RSS_URL || "https://hnrss.org/frontpage";
  try {
    const response = await fetchWithTimeout(url, { headers: { accept: "application/rss+xml, application/xml, text/xml, */*" } }, 8_000);
    if (!response.ok) {
      return blocked(`RSS feed returned HTTP ${response.status}`, { url });
    }
    const contentType = response.headers.get("content-type") || "";
    return {
      status: "ready",
      url,
      contentType,
      remediation: null
    };
  } catch (error) {
    return blocked(`RSS feed is not reachable: ${errorMessage(error)}`, {
      url,
      remediation: "Set `NERVA_RSS_URL` in `.env.real` to a reachable RSS/Atom feed."
    });
  }
}

async function checkLarkCli() {
  const cliPath = process.env.NERVA_LARK_CLI_PATH || "lark-cli";
  try {
    const { stdout, stderr } = await execFileAsync(cliPath, ["doctor"], { timeout: 8_000 });
    const output = `${stdout}${stderr}`;
    const ok = /"ok"\s*:\s*true/.test(output) || /\bok:\s*true\b/i.test(output);
    if (!ok) {
      return blocked("lark-cli doctor did not report ok", {
        cliPath,
        output: trimOutput(output),
        remediation: "Run `lark-cli doctor`, complete Feishu/Lark login, then set `NERVA_LARK_CLI_PATH` if the binary is not on PATH."
      });
    }
    return {
      status: "ready",
      cliPath,
      output: trimOutput(output),
      remediation: null
    };
  } catch (error) {
    return blocked(`lark-cli doctor failed: ${errorMessage(error)}`, {
      cliPath,
      remediation: "Install and authenticate `lark-cli`, run `lark-cli doctor`, then set `NERVA_LARK_CLI_PATH` if needed."
    });
  }
}

async function checkLarkCalendarRead(lark) {
  const remediation = larkCalendarScopeRemediation();
  if (lark.status !== "ready") {
    return blocked("lark-cli is not ready, so calendar scope cannot be checked", {
      cliPath: lark.cliPath || process.env.NERVA_LARK_CLI_PATH || "lark-cli",
      remediation
    });
  }
  try {
    const { stdout, stderr } = await execFileAsync(lark.cliPath, ["calendar", "+agenda", "--format", "json"], {
      timeout: 12_000
    });
    const output = `${stdout}${stderr}`;
    if (/missing_scope|calendar:calendar\.event:read|permission/i.test(output)) {
      return blocked("lark-cli calendar agenda is missing calendar read scope", {
        cliPath: lark.cliPath,
        output: trimOutput(output),
        remediation
      });
    }
    return {
      status: "ready",
      cliPath: lark.cliPath,
      output: trimOutput(output),
      remediation: null
    };
  } catch (error) {
    const output = `${error.stdout || ""}${error.stderr || ""}`;
    if (/missing_scope|calendar:calendar\.event:read|permission/i.test(output)) {
      return blocked("lark-cli calendar agenda is missing calendar read scope", {
        cliPath: lark.cliPath,
        output: trimOutput(output),
        remediation
      });
    }
    return blocked(`lark-cli calendar agenda failed: ${errorMessage(error)}`, {
      cliPath: lark.cliPath,
      output: trimOutput(output),
      remediation
    });
  }
}

async function checkLarkCalendarWrite(lark) {
  const remediation = larkCalendarScopeRemediation();
  if (lark.status !== "ready") {
    return blocked("lark-cli is not ready, so calendar write scope cannot be checked", {
      cliPath: lark.cliPath || process.env.NERVA_LARK_CLI_PATH || "lark-cli",
      remediation
    });
  }
  const create = await runLarkCalendarDryRun(lark.cliPath, [
    "calendar",
    "+create",
    "--summary",
    "Nerva capability check",
    "--start",
    "2026-06-12T10:00:00+08:00",
    "--end",
    "2026-06-12T10:30:00+08:00",
    "--dry-run",
    "--format",
    "json"
  ]);
  const update = await runLarkCalendarDryRun(lark.cliPath, [
    "calendar",
    "+update",
    "--event-id",
    "nerva_capability_check",
    "--summary",
    "Nerva capability check",
    "--dry-run",
    "--format",
    "json"
  ]);
  const outputs = [create.output, update.output].filter(Boolean).join("\n");
  if (!create.ok || !update.ok) {
    return blocked("lark-cli calendar write dry-run is missing create/update scope", {
      cliPath: lark.cliPath,
      output: trimOutput(outputs || [create.error, update.error].filter(Boolean).join("\n")),
      remediation
    });
  }
  return {
    status: "ready",
    cliPath: lark.cliPath,
    output: trimOutput(outputs),
    remediation: null
  };
}

async function runLarkCalendarDryRun(cliPath, args) {
  try {
    const { stdout, stderr } = await execFileAsync(cliPath, args, { timeout: 12_000 });
    const output = `${stdout}${stderr}`;
    if (/missing_scope|calendar:calendar\.event:(create|update)|permission/i.test(output)) {
      return { ok: false, output };
    }
    return { ok: true, output };
  } catch (error) {
    const output = `${error.stdout || ""}${error.stderr || ""}`;
    return { ok: false, output, error: errorMessage(error) };
  }
}

function larkCalendarScopeRemediation() {
  return 'Open Nerva, click "Authorize in Feishu" on the Feishu/Lark connector, and complete Calendar read/create/update authorization. CLI fallback: `lark-cli auth login --scope "calendar:calendar.event:read calendar:calendar.event:create calendar:calendar.event:update"`. Leave real calendar create/update smoke disabled unless intentionally writing real calendar events.';
}

async function checkEmail() {
  const required = [
    "NERVA_EMAIL_ACCOUNT",
    "NERVA_EMAIL_IMAP_HOST",
    "NERVA_EMAIL_IMAP_USER",
    "NERVA_EMAIL_IMAP_PASSWORD",
    "NERVA_EMAIL_SMTP_HOST",
    "NERVA_EMAIL_SMTP_USER",
    "NERVA_EMAIL_SMTP_PASSWORD",
    "NERVA_EMAIL_SMTP_FROM"
  ];
  const missing = required.filter((key) => !process.env[key]);
  const remediation =
    "Run `npm run configure:email-real` from `examples/nerva-inbox/web` to write `.env.real`; for Gmail use an app password. Required keys: `NERVA_EMAIL_ACCOUNT`, IMAP host/user/password, SMTP host/user/password/from.";
  if (missing.length) {
    return blocked("Email IMAP/SMTP env is incomplete", { missing, remediation });
  }

  const imap = {
    host: process.env.NERVA_EMAIL_IMAP_HOST,
    port: Number(process.env.NERVA_EMAIL_IMAP_PORT || 993),
    secure: process.env.NERVA_EMAIL_IMAP_SECURE !== "false"
  };
  const smtp = {
    host: process.env.NERVA_EMAIL_SMTP_HOST,
    port: Number(process.env.NERVA_EMAIL_SMTP_PORT || 587),
    secure: process.env.NERVA_EMAIL_SMTP_SECURE === "true",
    startTls: process.env.NERVA_EMAIL_SMTP_STARTTLS !== "false" && process.env.NERVA_EMAIL_SMTP_SECURE !== "true"
  };

  try {
    await checkPort(imap);
    await checkPort(smtp);
    return {
      status: "ready",
      account: process.env.NERVA_EMAIL_ACCOUNT,
      imap: redactEndpoint(imap),
      smtp: redactEndpoint(smtp),
      remediation: null
    };
  } catch (error) {
    return blocked(`Email endpoint is not reachable: ${errorMessage(error)}`, {
      account: process.env.NERVA_EMAIL_ACCOUNT,
      imap: redactEndpoint(imap),
      smtp: redactEndpoint(smtp),
      remediation
    });
  }
}

function blocked(reason, extra = {}) {
  return { status: "blocked", reason, ...extra };
}

async function fetchWithTimeout(url, init, timeoutMs) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

function checkPort(endpoint) {
  return new Promise((resolve, reject) => {
    const socketFactory = endpoint.secure ? tls.connect : net.createConnection;
    const socket = socketFactory({ host: endpoint.host, port: endpoint.port, servername: endpoint.host });
    const timeout = setTimeout(() => {
      socket.destroy();
      reject(new Error(`${endpoint.host}:${endpoint.port} timed out`));
    }, 8_000);
    socket.once("connect", finish);
    socket.once("secureConnect", finish);
    socket.once("error", (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    function finish() {
      clearTimeout(timeout);
      socket.end();
      resolve();
    }
  });
}

function redactEndpoint(endpoint) {
  return {
    host: endpoint.host,
    port: endpoint.port,
    secure: endpoint.secure,
    startTls: endpoint.startTls
  };
}

function trimOutput(value) {
  const text = String(value || "").trim();
  return text.length > 1_200 ? `${text.slice(0, 1_200)}...` : text;
}

function errorMessage(error) {
  if (error?.message) return error.message;
  return String(error);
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
