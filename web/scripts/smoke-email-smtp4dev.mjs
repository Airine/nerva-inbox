import { execFile } from "node:child_process";
import { readFile, rm, writeFile } from "node:fs/promises";
import net from "node:net";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const envUrl = new URL("../.env.real", import.meta.url);
const containerName = `nerva-smtp4dev-${process.pid}`;
const image = process.env.NERVA_SMTP4DEV_IMAGE || "rnwood/smtp4dev:v3";
const account = "nerva@localhost";
const password = "nerva-password";

let previousEnv;
let containerStarted = false;
try {
  previousEnv = await readFile(envUrl, "utf8");
} catch {
  previousEnv = undefined;
}

try {
  await execFileAsync("docker", ["--version"], { timeout: 10_000 });
  await execFileAsync(
    "docker",
    [
      "run",
      "-d",
      "--rm",
      "--name",
      containerName,
      "-e",
      "ServerOptions__Urls=http://*:80",
      "-e",
      "ServerOptions__HostName=smtp4dev",
      "-e",
      "ServerOptions__Database=",
      "-e",
      "ServerOptions__TlsMode=None",
      "-e",
      "ServerOptions__LockSettings=true",
      "-p",
      "127.0.0.1::25",
      "-p",
      "127.0.0.1::143",
      image
    ],
    { timeout: 300_000 }
  );
  containerStarted = true;

  const smtpPort = await dockerMappedPort("25/tcp");
  const imapPort = await dockerMappedPort("143/tcp");
  await waitForPort(smtpPort, "SMTP");
  await waitForPort(imapPort, "IMAP");
  await sendSMTPSeed(smtpPort);

  await writeFile(
    envUrl,
    [
      "NERVA_RSS_URL=https://hnrss.org/frontpage",
      "NERVA_LARK_CLI_PATH=lark-cli",
      `NERVA_EMAIL_ACCOUNT=${account}`,
      "NERVA_EMAIL_IMAP_HOST=127.0.0.1",
      `NERVA_EMAIL_IMAP_PORT=${imapPort}`,
      `NERVA_EMAIL_IMAP_USER=${account}`,
      `NERVA_EMAIL_IMAP_PASSWORD=${password}`,
      "NERVA_EMAIL_IMAP_SECURE=false",
      "NERVA_EMAIL_SMTP_HOST=127.0.0.1",
      `NERVA_EMAIL_SMTP_PORT=${smtpPort}`,
      `NERVA_EMAIL_SMTP_USER=${account}`,
      `NERVA_EMAIL_SMTP_PASSWORD=${password}`,
      `NERVA_EMAIL_SMTP_FROM=${account}`,
      "NERVA_EMAIL_SMTP_SECURE=false",
      "NERVA_EMAIL_SMTP_STARTTLS=false",
      `NERVA_EMAIL_REAL_SEND_TO=${account}`,
      "NERVA_EMAIL_REAL_SEND_SUBJECT=Nerva smtp4dev smoke send",
      "NERVA_EMAIL_REAL_SEND_TEXT=Nerva verified local SMTP send through smtp4dev.",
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
  assert(stdout.includes('"provider": "email"') && stdout.includes('"status": "synced"'), "smtp4dev strict smoke should sync Email");
  assert(stdout.includes('"provider": "email"') && stdout.includes('"status": "sent"'), "smtp4dev strict smoke should send Email");
} finally {
  if (previousEnv === undefined) await rm(envUrl, { force: true });
  else await writeFile(envUrl, previousEnv, "utf8");
  if (containerStarted) {
    await execFileAsync("docker", ["rm", "-f", containerName], { timeout: 30_000 }).catch(() => undefined);
  }
}

async function dockerMappedPort(containerPort) {
  const { stdout } = await execFileAsync("docker", ["port", containerName, containerPort], { timeout: 10_000 });
  const match = stdout.trim().match(/:(\d+)$/);
  if (!match) throw new Error(`Could not determine mapped port for ${containerPort}: ${stdout}`);
  return Number(match[1]);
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
      "Subject: smtp4dev local Email connector",
      "",
      "smtp4dev delivered this local message for Nerva.",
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
