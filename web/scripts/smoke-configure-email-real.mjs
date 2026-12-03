import { spawn } from "node:child_process";
import { readFile, rm, writeFile } from "node:fs/promises";
const envUrl = new URL("../.env.real", import.meta.url);

let previousEnv;
try {
  previousEnv = await readFile(envUrl, "utf8");
} catch {
  previousEnv = undefined;
}

try {
  await writeFile(envUrl, "NERVA_RSS_URL=https://hnrss.org/frontpage\nNERVA_LARK_CLI_PATH=lark-cli\n", "utf8");
  const input = [
    "gmail",
    "maya@example.com",
    "",
    "",
    "",
    "imap-secret",
    "",
    "",
    "",
    "",
    "smtp-secret",
    "",
    "",
    "",
    "n"
  ].join("\n");

  const { stdout } = await runWithInput("node", ["scripts/configure-email-real.mjs", "--no-doctor"], input);
  const content = await readFile(envUrl, "utf8");

  assert(stdout.includes(".env.real"), "configure script should report .env.real output");
  assert(content.includes("NERVA_RSS_URL=https://hnrss.org/frontpage"), "configure script should preserve existing env keys");
  assert(content.includes("NERVA_EMAIL_ACCOUNT=maya@example.com"), "configure script should write account");
  assert(content.includes("NERVA_EMAIL_IMAP_HOST=imap.gmail.com"), "configure script should use Gmail IMAP host");
  assert(content.includes("NERVA_EMAIL_IMAP_PORT=993"), "configure script should use Gmail IMAP port");
  assert(content.includes("NERVA_EMAIL_IMAP_SECURE=true"), "configure script should use Gmail IMAP TLS");
  assert(content.includes("NERVA_EMAIL_SMTP_HOST=smtp.gmail.com"), "configure script should use Gmail SMTP host");
  assert(content.includes("NERVA_EMAIL_SMTP_PORT=465"), "configure script should use Gmail SMTP implicit TLS");
  assert(content.includes("NERVA_EMAIL_SMTP_SECURE=true"), "configure script should use Gmail SMTP TLS");
  assert(content.includes("NERVA_EMAIL_SMTP_STARTTLS=false"), "configure script should disable STARTTLS for implicit TLS");
  assert(content.includes("NERVA_EMAIL_REAL_SEND_TO=") === false, "configure script should not enable real sends by default");
} finally {
  if (previousEnv === undefined) await rm(envUrl, { force: true });
  else await writeFile(envUrl, previousEnv, "utf8");
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function runWithInput(command, args, inputText) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: new URL("..", import.meta.url), stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    const timeout = setTimeout(() => {
      child.kill("SIGTERM");
      reject(new Error(`${command} ${args.join(" ")} timed out\n${stdout}\n${stderr}`));
    }, 15_000);
    child.stdout.on("data", (chunk) => {
      stdout += String(chunk);
    });
    child.stderr.on("data", (chunk) => {
      stderr += String(chunk);
    });
    child.on("error", (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    child.on("exit", (code) => {
      clearTimeout(timeout);
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(`${command} ${args.join(" ")} exited ${code}\n${stdout}\n${stderr}`));
    });
    child.stdin.end(`${inputText}\n`);
  });
}
