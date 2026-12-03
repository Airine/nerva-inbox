import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const server = createServer((request, response) => {
  if (request.url === "/strict-rss.xml") {
    response.writeHead(200, { "content-type": "application/rss+xml" });
    response.end(`<?xml version="1.0"?>
      <rss version="2.0"><channel><title>strict smoke</title>
      <item><guid>strict-rss-1</guid><title>RSS strict smoke item</title><description>ok</description></item>
      </channel></rss>`);
    return;
  }
  response.writeHead(404).end();
});

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const { port } = server.address();
const tmp = await mkdtemp(join(tmpdir(), "nerva-strict-lark-"));
const larkCliPath = join(tmp, "lark-cli");
await writeFile(larkCliPath, `#!/usr/bin/env node
const args = process.argv.slice(2);
if (args.includes("doctor")) {
  console.log(JSON.stringify({ ok: true }));
  process.exit(0);
}
if (args.includes("--version")) {
  console.log("lark-cli strict mock 1.0.0");
  process.exit(0);
}
if (args.includes("im") && args.includes("+messages-search")) {
  console.log(JSON.stringify({ messages: [{ id: "lark-strict-1", text: "strict lark message" }] }));
  process.exit(0);
}
if (args.includes("calendar") && args.includes("+agenda")) {
  console.log(JSON.stringify({ ok: false, error: { type: "missing_scope", message: "missing required scope(s): calendar:calendar.event:read" } }));
  process.exit(3);
}
console.log(JSON.stringify({ ok: true, args }));
`, "utf8");
await chmod(larkCliPath, 0o755);

try {
  const result = await new Promise((resolve) => {
    const child = spawn(process.execPath, ["scripts/smoke-real-connectors.mjs"], {
      cwd: new URL("..", import.meta.url),
      env: {
        PATH: process.env.PATH,
        NERVA_BASE_URL: process.env.NERVA_BASE_URL ?? "http://localhost:3100",
        NERVA_RSS_URL: `http://127.0.0.1:${port}/strict-rss.xml`,
        NERVA_REAL_CONNECTORS_STRICT: "true",
        NERVA_LARK_CLI_PATH: larkCliPath
      },
      stdio: ["ignore", "pipe", "pipe"]
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    child.on("close", (code) => resolve({ code, stdout, stderr }));
  });
  assert(result.code !== 0, "strict real connector smoke should fail when connectors are skipped");
  assert(result.stderr.includes("Strict real connector smoke failed"), "strict failure should explain skipped connectors");
  assert(result.stderr.includes("lark") && result.stderr.includes("email"), "strict failure should list skipped providers");
  assert(result.stderr.includes("Authorize in Feishu"), "strict failure should point to the Nerva frontend Feishu authorization CTA");
  assert(result.stderr.includes("CLI fallback") && result.stderr.includes('lark-cli auth login --scope "calendar:calendar.event:read'), "strict failure should include CLI auth only as a fallback");
  assert(result.stderr.includes("npm run configure:email-real"), "strict failure should include Email configuration helper remediation");
  console.log("strict real connector skip smoke passed");
} finally {
  await new Promise((resolve) => server.close(resolve));
  await rm(tmp, { recursive: true, force: true });
}
