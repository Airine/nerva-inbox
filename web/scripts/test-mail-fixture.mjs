import assert from "node:assert/strict";
import net from "node:net";
import { once } from "node:events";
import test from "node:test";
import hoodiecrow from "hoodiecrow-imap";
import { startSMTPServer } from "hoodiecrow-imap/lib/hoodiecrowSMTPServer.js";

// Dependency compatibility only. Never loads .env files, invokes lark-cli, or
// connects to the app, a user's mailbox, or an external SMTP service.
test("Hoodiecrow receives local SMTP and exposes it through authenticated IMAP", { timeout: 15000 }, async () => {
  const imap = hoodiecrow({ users: { fixture: { password: "local-fixture-only" } }, storage: { INBOX: { messages: [] } } });
  const sockets = [];
  let smtp;
  try {
    imap.listen(0, "127.0.0.1");
    await once(imap.server, "listening");
    smtp = startSMTPServer({ port: 0, host: "127.0.0.1" }, imap);
    await once(smtp.server, "listening");
    const smtpClient = connect(smtp.server.address().port);
    sockets.push(smtpClient.socket);
    await smtpClient.read(/^220 /m);
    await smtpClient.command("EHLO localhost", /^250 /m);
    await smtpClient.command("MAIL FROM:<fixture@localhost>", /^250 /m);
    await smtpClient.command("RCPT TO:<fixture@localhost>", /^250 /m);
    await smtpClient.command("DATA", /^354 /m);
    await smtpClient.command("From: fixture@localhost\r\nTo: fixture@localhost\r\nSubject: Local dependency compatibility\r\n\r\nLocal fixture body.\r\n.", /^250 /m);
    await smtpClient.command("QUIT", /^221 /m);
    smtpClient.socket.end();

    const client = connect(imap.server.address().port);
    sockets.push(client.socket);
    await client.read(/^\* OK/m);
    await client.command('a1 LOGIN "fixture" "local-fixture-only"', /^a1 OK/m);
    await client.command("a2 SELECT INBOX", /^a2 OK/m);
    const search = await client.command("a3 UID SEARCH ALL", /^a3 OK/m);
    const uid = search.match(/^\* SEARCH (\d+)/m)?.[1];
    assert.ok(uid, "SMTP message must appear in INBOX");
    const message = await client.command(`a4 UID FETCH ${uid} (BODY.PEEK[])`, /^a4 OK/m);
    assert.match(message, /Local dependency compatibility/);
    assert.match(message, /Local fixture body/);
    await client.command("a5 LOGOUT", /^a5 OK/m);
    client.socket.end();
  } finally {
    sockets.forEach(socket => socket.destroy());
    if (smtp) await new Promise(resolve => smtp.close(resolve));
    await new Promise(resolve => imap.close(resolve));
  }
});

function connect(port) {
  const socket = net.createConnection({ port, host: "127.0.0.1" });
  socket.setEncoding("utf8");
  let buffer = "";
  let pending;
  let failure;
  function update() {
    if (!pending) return;
    if (failure) { const waiter = pending; pending = undefined; waiter.reject(failure); }
    else if (pending.pattern.test(buffer)) { const waiter = pending; pending = undefined; waiter.resolve(buffer); }
  }
  socket.on("data", data => { buffer += data; update(); });
  socket.on("error", error => { failure = error; update(); });
  const read = pattern => new Promise((resolve, reject) => {
    const timer = setTimeout(() => { pending = undefined; reject(new Error("Local fixture protocol timed out")); }, 3000);
    pending = { pattern, resolve: value => { clearTimeout(timer); resolve(value); }, reject: error => { clearTimeout(timer); reject(error); } };
    update();
  });
  return { socket, read, command: (line, pattern) => { buffer = ""; socket.write(`${line}\r\n`); return read(pattern); } };
}
