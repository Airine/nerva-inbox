import { readFile, rm, writeFile } from "node:fs/promises";
import net from "node:net";

const baseUrl = process.env.NERVA_BASE_URL ?? "http://localhost:3100";
const envUrl = new URL("../.env.real", import.meta.url);
let previousEnv;
try {
  previousEnv = await readFile(envUrl, "utf8");
} catch {
  previousEnv = undefined;
}

const imapServer = net.createServer((socket) => {
  socket.setEncoding("utf8");
  socket.write("* OK mock imap ready\r\n");
  socket.on("data", (chunk) => {
    const text = String(chunk);
    if (/LOGIN/i.test(text)) socket.write("A1 OK login\r\n");
    else if (/SELECT INBOX/i.test(text)) socket.write("* 1 EXISTS\r\nA2 OK select\r\n");
    else if (/UID SEARCH UNSEEN/i.test(text)) socket.write("* SEARCH 100\r\nA3 OK search\r\n");
    else if (/UID FETCH/i.test(text)) socket.write('* 1 FETCH (UID 100 RFC822 {92}\r\nFrom: env@example.com\r\nSubject: Email from .env.real\r\n\r\nEmail loaded through .env.real.\r\n)\r\nA5 OK fetch\r\n');
    else if (/LOGOUT/i.test(text)) {
      socket.write("* BYE\r\nA6 OK logout\r\n");
      socket.end();
    } else socket.write("OK\r\n");
  });
});

const smtpServer = net.createServer((socket) => {
  socket.setEncoding("utf8");
  socket.write("220 mock smtp\r\n");
  socket.on("data", (chunk) => {
    const text = String(chunk);
    if (/EHLO/i.test(text)) socket.write("250-mock\r\n250 STARTTLS\r\n");
    else if (/QUIT/i.test(text)) {
      socket.write("221 bye\r\n");
      socket.end();
    } else socket.write("250 OK\r\n");
  });
});

try {
  const imapPort = await listen(imapServer);
  const smtpPort = await listen(smtpServer);
  await writeFile(
    envUrl,
    [
      "NERVA_EMAIL_ACCOUNT=env@example.com",
      "NERVA_EMAIL_IMAP_HOST=127.0.0.1",
      `NERVA_EMAIL_IMAP_PORT=${imapPort}`,
      "NERVA_EMAIL_IMAP_USER=env@example.com",
      "NERVA_EMAIL_IMAP_PASSWORD=imap-secret",
      "NERVA_EMAIL_IMAP_SECURE=false",
      "NERVA_EMAIL_SMTP_HOST=127.0.0.1",
      `NERVA_EMAIL_SMTP_PORT=${smtpPort}`,
      "NERVA_EMAIL_SMTP_USER=env@example.com",
      "NERVA_EMAIL_SMTP_PASSWORD=smtp-secret",
      "NERVA_EMAIL_SMTP_FROM=env@example.com",
      "NERVA_EMAIL_SMTP_SECURE=false",
      "NERVA_EMAIL_SMTP_STARTTLS=false",
      ""
    ].join("\n"),
    "utf8"
  );

  const setup = await request("/api/connectors/email/connect", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({})
  });
  assert(setup.configSummary?.imapCredentialsStored === true, "email connect should load IMAP credentials from .env.real");
  assert(setup.configSummary?.smtpCredentialsStored === true, "email connect should load SMTP credentials from .env.real");
  assert(!JSON.stringify(setup).includes("imap-secret"), "email connect leaked .env.real IMAP secret");
  assert(!JSON.stringify(setup).includes("smtp-secret"), "email connect leaked .env.real SMTP secret");

  const status = await request("/api/connectors/email/status");
  assert(status.readiness?.imap?.status === "ready", "email IMAP readiness should be ready after .env.real connect");
  assert(status.readiness?.smtp?.status === "ready", "email SMTP readiness should be ready after .env.real connect");

  const sync = await request("/api/connectors/email/sync", { method: "POST" });
  assert(sync.workerOutput?.normalizedInboxItem?.subject === "Email from .env.real", "email sync should read IMAP from .env.real config");
} finally {
  if (previousEnv === undefined) await rm(envUrl, { force: true });
  else await writeFile(envUrl, previousEnv, "utf8");
  imapServer.close();
  smtpServer.close();
}

async function listen(server) {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return server.address().port;
}

async function request(path, init) {
  const response = await fetch(`${baseUrl}${path}`, init);
  const body = await response.json().catch(() => undefined);
  if (!response.ok) throw new Error(`${path} returned ${response.status}: ${JSON.stringify(body)}`);
  return body;
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
