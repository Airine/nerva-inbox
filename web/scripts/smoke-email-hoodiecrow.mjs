import { execFile, spawn } from "node:child_process";
import { readFile, rm, writeFile } from "node:fs/promises";
import net from "node:net";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const envUrl = new URL("../.env.real", import.meta.url);
const account = "nerva@localhost";
const user = "testuser";
const password = "testpass";

let previousEnv;
let hoodiecrowProcess;
try {
  previousEnv = await readFile(envUrl, "utf8");
} catch {
  previousEnv = undefined;
}

try {
  const imapPort = await getFreePort();
  const smtpPort = await getFreePort();
  hoodiecrowProcess = spawn(
    process.execPath,
    [new URL("../node_modules/.bin/hoodiecrow", import.meta.url).pathname, "-p", String(imapPort), `--smtpPort=${smtpPort}`],
    {
      cwd: new URL("..", import.meta.url),
      stdio: ["ignore", "pipe", "pipe"]
    }
  );
  hoodiecrowProcess.stdout.on("data", (chunk) => process.stdout.write(chunk));
  hoodiecrowProcess.stderr.on("data", (chunk) => process.stderr.write(chunk));
  hoodiecrowProcess.once("exit", (code, signal) => {
    if (code !== null && code !== 0) console.error(`Hoodiecrow exited with code ${code}`);
    else if (signal) console.error(`Hoodiecrow exited with signal ${signal}`);
  });
  await waitForPort(imapPort, "IMAP");
  await waitForPort(smtpPort, "SMTP");
  await sendSMTPSeed(smtpPort);

  await writeFile(
    envUrl,
    [
      "NERVA_RSS_URL=https://hnrss.org/frontpage",
      "NERVA_LARK_CLI_PATH=lark-cli",
      `NERVA_EMAIL_ACCOUNT=${account}`,
      "NERVA_EMAIL_IMAP_HOST=127.0.0.1",
      `NERVA_EMAIL_IMAP_PORT=${imapPort}`,
      `NERVA_EMAIL_IMAP_USER=${user}`,
      `NERVA_EMAIL_IMAP_PASSWORD=${password}`,
      "NERVA_EMAIL_IMAP_SECURE=false",
      "NERVA_EMAIL_SMTP_HOST=127.0.0.1",
      `NERVA_EMAIL_SMTP_PORT=${smtpPort}`,
      `NERVA_EMAIL_SMTP_USER=${user}`,
      `NERVA_EMAIL_SMTP_PASSWORD=${password}`,
      `NERVA_EMAIL_SMTP_FROM=${account}`,
      "NERVA_EMAIL_SMTP_SECURE=false",
      "NERVA_EMAIL_SMTP_STARTTLS=false",
      `NERVA_EMAIL_REAL_SEND_TO=${account}`,
      "NERVA_EMAIL_REAL_SEND_SUBJECT=Nerva Hoodiecrow smoke send",
      "NERVA_EMAIL_REAL_SEND_TEXT=Nerva verified local SMTP send through Hoodiecrow.",
      ""
    ].join("\n"),
    "utf8"
  );

  const { stdout, stderr } = await execFileAsync("npm", ["run", "smoke:real-connectors:strict"], {
    cwd: new URL("..", import.meta.url),
    timeout: 180_000
  });
  process.stdout.write(stdout);
  process.stderr.write(stderr);
  assert(stdout.includes('"provider": "email"') && stdout.includes('"status": "synced"'), "Hoodiecrow strict smoke should sync Email");
  assert(stdout.includes('"provider": "email"') && stdout.includes('"status": "sent"'), "Hoodiecrow strict smoke should send Email");
} finally {
  if (previousEnv === undefined) await rm(envUrl, { force: true });
  else await writeFile(envUrl, previousEnv, "utf8");
  await stopProcess(hoodiecrowProcess);
}

async function waitForPort(port, label) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < 30_000) {
    if (await canConnect(port)) return;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`${label} port ${port} did not become reachable`);
}

function canConnect(port) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: "127.0.0.1", port });
    const finish = (ok) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(1_000);
    socket.once("connect", () => finish(true));
    socket.once("timeout", () => finish(false));
    socket.once("error", () => finish(false));
  });
}

async function getFreePort() {
  const server = net.createServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

async function stopProcess(child) {
  if (!child || child.exitCode !== null) return;
  child.kill("SIGTERM");
  await new Promise((resolve) => {
    const timer = setTimeout(() => {
      if (child.exitCode === null) child.kill("SIGKILL");
      resolve();
    }, 5_000);
    child.once("exit", () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

async function sendSMTPSeed(port) {
  const socket = net.createConnection({ host: "127.0.0.1", port });
  socket.setEncoding("utf8");
  let buffer = "";
  socket.on("data", (chunk) => {
    buffer += chunk;
  });
  await once(socket, "connect");
  await readUntil(/^220/m);
  await command("EHLO nerva.local", /^250[\s-]/m);
  await command(`MAIL FROM:<${account}>`, /^250/m);
  await command(`RCPT TO:<${account}>`, /^250|^251/m);
  await command("DATA", /^354/m);
  await command(
    [
      `From: ${account}`,
      `To: ${account}`,
      "Subject: Hoodiecrow local Email connector",
      "",
      "Hoodiecrow delivered this local message for Nerva.",
      "."
    ].join("\r\n"),
    /^250/m
  );
  await command("QUIT", /^221|^250/m).catch(() => undefined);
  socket.end();

  function command(line, pattern) {
    buffer = "";
    socket.write(`${line}\r\n`);
    return readUntil(pattern);
  }

  function readUntil(pattern) {
    return new Promise((resolve, reject) => {
      const startedAt = Date.now();
      const interval = setInterval(() => {
        if (pattern.test(buffer)) {
          clearInterval(interval);
          resolve(buffer);
        } else if (Date.now() - startedAt > 8_000) {
          clearInterval(interval);
          reject(new Error(`SMTP response timed out waiting for ${pattern}: ${buffer}`));
        }
      }, 50);
    });
  }
}

function once(emitter, event) {
  return new Promise((resolve, reject) => {
    emitter.once(event, resolve);
    emitter.once("error", reject);
  });
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
