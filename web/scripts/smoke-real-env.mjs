import { createServer } from "node:http";
import { createServer as createNetServer } from "node:net";
import { spawn } from "node:child_process";
import { writeFile, rm } from "node:fs/promises";

const envPath = new URL("../.env.real", import.meta.url);
let rssHit = false;
let smtpTranscript = "";

const server = createServer((request, response) => {
  if (request.url === "/custom-rss.xml") {
    rssHit = true;
    response.writeHead(200, { "content-type": "application/rss+xml" });
    response.end(`<?xml version="1.0"?>
      <rss version="2.0"><channel><title>env smoke</title>
      <item><guid>env-rss-1</guid><title>RSS from env real file</title><description>ok</description></item>
      </channel></rss>`);
    return;
  }
  response.writeHead(404).end();
});
const imapMessage = [
  "From: Ana <ana@example.com>",
  "Subject: Email from real env mock",
  "Date: Thu, 11 Jun 2026 09:00:00 +0800",
  "",
  "Email fixture reached IMAP through real env smoke."
].join("\r\n");
const imapServer = createNetServer((socket) => {
  socket.on("error", () => {});
  socket.setEncoding("utf8");
  socket.write("* OK Nerva real env mock IMAP\r\n");
  socket.on("data", (chunk) => {
    const text = String(chunk);
    const tag = text.match(/^(\S+)/)?.[1] || "A";
    if (text.includes("LOGIN")) socket.write(`${tag} OK LOGIN completed\r\n`);
    else if (text.includes("SELECT")) socket.write(`* 1 EXISTS\r\n${tag} OK SELECT completed\r\n`);
    else if (text.includes("UID SEARCH UNSEEN")) socket.write(`* SEARCH 201\r\n${tag} OK SEARCH completed\r\n`);
    else if (text.includes("UID FETCH")) socket.write(`* 1 FETCH (UID 201 RFC822 {${Buffer.byteLength(imapMessage)}}\r\n${imapMessage}\r\n)\r\n${tag} OK FETCH completed\r\n`);
    else if (text.includes("LOGOUT")) {
      socket.write(`* BYE\r\n${tag} OK LOGOUT completed\r\n`);
      socket.end();
    } else socket.write(`${tag} OK completed\r\n`);
  });
});
const smtpServer = createNetServer((socket) => {
  socket.on("error", () => {});
  socket.setEncoding("utf8");
  socket.write("220 Nerva real env mock SMTP\r\n");
  socket.on("data", (chunk) => {
    const text = String(chunk);
    smtpTranscript += text;
    if (text.startsWith("EHLO") || text.startsWith("HELO")) socket.write("250-nerva.local\r\n250 OK\r\n");
    else if (text.startsWith("MAIL FROM")) socket.write("250 OK\r\n");
    else if (text.startsWith("RCPT TO")) socket.write("250 OK\r\n");
    else if (text.startsWith("DATA")) socket.write("354 End data with <CR><LF>.<CR><LF>\r\n");
    else if (text.includes("\r\n.\r\n")) socket.write("250 queued\r\n");
    else if (text.startsWith("QUIT")) {
      socket.write("221 bye\r\n");
      socket.end();
    } else socket.write("250 OK\r\n");
  });
});

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const { port } = server.address();
await new Promise((resolve) => imapServer.listen(0, "127.0.0.1", resolve));
await new Promise((resolve) => smtpServer.listen(0, "127.0.0.1", resolve));
const { port: imapPort } = imapServer.address();
const { port: smtpPort } = smtpServer.address();

try {
  await writeFile(envPath, [
    `NERVA_RSS_URL=http://127.0.0.1:${port}/custom-rss.xml`,
    "NERVA_EMAIL_ACCOUNT=maya@example.com",
    "NERVA_EMAIL_IMAP_HOST=127.0.0.1",
    `NERVA_EMAIL_IMAP_PORT=${imapPort}`,
    "NERVA_EMAIL_IMAP_USER=maya@example.com",
    "NERVA_EMAIL_IMAP_PASSWORD=imap-secret",
    "NERVA_EMAIL_IMAP_SECURE=false",
    "NERVA_EMAIL_SMTP_HOST=127.0.0.1",
    `NERVA_EMAIL_SMTP_PORT=${smtpPort}`,
    "NERVA_EMAIL_SMTP_USER=maya@example.com",
    "NERVA_EMAIL_SMTP_PASSWORD=smtp-secret",
    "NERVA_EMAIL_SMTP_FROM=maya@example.com",
    "NERVA_EMAIL_SMTP_SECURE=false",
    "NERVA_EMAIL_SMTP_STARTTLS=false",
    "NERVA_EMAIL_REAL_SEND_TO=real-smoke@example.com",
    ""
  ].join("\n"), "utf8");
  const result = await new Promise((resolve) => {
    const child = spawn(process.execPath, ["scripts/smoke-real-connectors.mjs"], {
      cwd: new URL("..", import.meta.url),
      env: {
        PATH: process.env.PATH,
        NERVA_BASE_URL: process.env.NERVA_BASE_URL ?? "http://localhost:3100"
      },
      stdio: ["ignore", "pipe", "pipe"]
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    child.on("close", (code) => resolve({ code, stdout, stderr }));
  });
  assert(result.code === 0, `real connector smoke failed: ${result.stderr || result.stdout}`);
  assert(rssHit, "smoke-real-connectors did not load NERVA_RSS_URL from .env.real");
  assert(result.stdout.includes('"status": "sent"'), "real connector smoke did not report opt-in Email send");
  assert(smtpTranscript.includes("RCPT TO:<real-smoke@example.com>"), "opt-in Email send did not use NERVA_EMAIL_REAL_SEND_TO");
  console.log("real connector env smoke passed");
} finally {
  await rm(envPath, { force: true });
  await new Promise((resolve) => server.close(resolve));
  await new Promise((resolve) => imapServer.close(resolve));
  await new Promise((resolve) => smtpServer.close(resolve));
}
