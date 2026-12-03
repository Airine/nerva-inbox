import { execFile } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const args = new Set(process.argv.slice(2));
const runDoctor = !args.has("--no-doctor");
const envUrl = new URL("../.env.real", import.meta.url);
const scriptedAnswers = input.isTTY ? undefined : (await readAllStdin()).split(/\r?\n/);

const rl = readline.createInterface({ input, output });
try {
  const profile = normalizeProfile(await ask("Provider profile [gmail/generic]", "gmail"));
  const account = await ask("Email account", "");
  const defaults = providerDefaults(profile, account);
  const imapHost = await ask("IMAP host", defaults.imapHost);
  const imapPort = await ask("IMAP port", String(defaults.imapPort));
  const imapUser = await ask("IMAP user", account);
  const imapPassword = await ask("IMAP password / app password", "");
  const imapSecure = await ask("IMAP TLS [true/false]", String(defaults.imapSecure));
  const smtpHost = await ask("SMTP host", defaults.smtpHost);
  const smtpPort = await ask("SMTP port", String(defaults.smtpPort));
  const smtpUser = await ask("SMTP user", account);
  const smtpPassword = await ask("SMTP password / app password", "");
  const smtpFrom = await ask("SMTP From", account);
  const smtpSecure = await ask("SMTP TLS [true/false]", String(defaults.smtpSecure));
  const smtpStartTls = await ask("SMTP STARTTLS [true/false]", String(defaults.smtpStartTls));
  const enableRealSend = /^y(es)?$/i.test(await ask("Enable opt-in real send smoke now? [y/N]", "n"));
  const realSendTo = enableRealSend ? await ask("Real send smoke recipient", account) : "";

  const next = {
    NERVA_EMAIL_ACCOUNT: account,
    NERVA_EMAIL_IMAP_HOST: imapHost,
    NERVA_EMAIL_IMAP_PORT: imapPort,
    NERVA_EMAIL_IMAP_USER: imapUser,
    NERVA_EMAIL_IMAP_PASSWORD: imapPassword,
    NERVA_EMAIL_IMAP_SECURE: imapSecure,
    NERVA_EMAIL_SMTP_HOST: smtpHost,
    NERVA_EMAIL_SMTP_PORT: smtpPort,
    NERVA_EMAIL_SMTP_USER: smtpUser,
    NERVA_EMAIL_SMTP_PASSWORD: smtpPassword,
    NERVA_EMAIL_SMTP_FROM: smtpFrom,
    NERVA_EMAIL_SMTP_SECURE: smtpSecure,
    NERVA_EMAIL_SMTP_STARTTLS: smtpStartTls
  };
  if (enableRealSend) {
    next.NERVA_EMAIL_REAL_SEND_TO = realSendTo;
    next.NERVA_EMAIL_REAL_SEND_SUBJECT = "Nerva real connector smoke";
    next.NERVA_EMAIL_REAL_SEND_TEXT = "Nerva verified SMTP send.";
  }

  await writeMergedEnv(next);
  console.log(`Wrote Email IMAP/SMTP settings to ${new URL("../.env.real", import.meta.url).pathname}`);
  console.log("Secrets were written locally only. Real send smoke is disabled unless NERVA_EMAIL_REAL_SEND_TO is set.");

  if (runDoctor) {
    const { stdout, stderr } = await execFileAsync("node", ["scripts/doctor-real-connectors.mjs"], {
      cwd: new URL("..", import.meta.url),
      timeout: 30_000
    });
    process.stdout.write(stdout);
    process.stderr.write(stderr);
  }
} finally {
  rl.close();
}

async function ask(question, defaultValue) {
  if (scriptedAnswers) {
    const answer = scriptedAnswers.shift()?.trim();
    return answer || defaultValue;
  }
  const suffix = defaultValue ? ` (${defaultValue})` : "";
  const answer = await rl.question(`${question}${suffix}: `);
  return answer.trim() || defaultValue;
}

function readAllStdin() {
  return new Promise((resolve, reject) => {
    let data = "";
    input.setEncoding("utf8");
    input.on("data", (chunk) => {
      data += chunk;
    });
    input.on("end", () => resolve(data));
    input.on("error", reject);
  });
}

function normalizeProfile(value) {
  const normalized = value.trim().toLowerCase();
  return normalized === "generic" ? "generic" : "gmail";
}

function providerDefaults(profile, account) {
  if (profile === "gmail" || account.endsWith("@gmail.com")) {
    return {
      imapHost: "imap.gmail.com",
      imapPort: 993,
      imapSecure: true,
      smtpHost: "smtp.gmail.com",
      smtpPort: 465,
      smtpSecure: true,
      smtpStartTls: false
    };
  }
  return {
    imapHost: "",
    imapPort: 993,
    imapSecure: true,
    smtpHost: "",
    smtpPort: 587,
    smtpSecure: false,
    smtpStartTls: true
  };
}

async function writeMergedEnv(next) {
  let content = "";
  try {
    content = await readFile(envUrl, "utf8");
  } catch {
    content = "";
  }
  const lines = content.split(/\r?\n/);
  const used = new Set();
  const rewritten = lines.map((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) return line;
    const key = trimmed.slice(0, trimmed.indexOf("=")).trim();
    if (!(key in next)) return line;
    used.add(key);
    return `${key}=${quoteEnvValue(next[key])}`;
  });
  for (const [key, value] of Object.entries(next)) {
    if (!used.has(key)) rewritten.push(`${key}=${quoteEnvValue(value)}`);
  }
  await writeFile(envUrl, `${rewritten.join("\n").replace(/\n+$/g, "")}\n`, "utf8");
}

function quoteEnvValue(value) {
  const text = String(value ?? "");
  if (!text || /[\s#"'\\]/.test(text)) return JSON.stringify(text);
  return text;
}
