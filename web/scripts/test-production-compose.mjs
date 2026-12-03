import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

// Disposable local Docker projects only. Never reads a production env file,
// Keychain item, database, volume, or mailbox. Requires a prebuilt image.
const exec = promisify(execFile);
const root = fileURLToPath(new URL("../", import.meta.url));
const composeFile = fileURLToPath(new URL("../ops/compose.production.yml", import.meta.url));
const project = `nerva-acceptance-${randomBytes(6).toString("hex")}`;
const restoreProject = `${project}-restore`;
const inherited = Object.fromEntries(["PATH", "HOME", "TMPDIR"].filter(key => process.env[key]).map(key => [key, process.env[key]]));
const docker = async args => (await exec("docker", args, { env: inherited, cwd: root, timeout: 120000, maxBuffer: 8 * 1024 * 1024 })).stdout;
const context = (await docker(["context", "show"])).trim();
const contextConfig = JSON.parse(await docker(["context", "inspect", context]))[0];
assert.ok(contextConfig.Endpoints.docker.Host.startsWith("unix://"), "Acceptance requires a local Docker engine");
const image = JSON.parse(await docker(["--context", context, "image", "inspect", "nerva-inbox:local-verification-20261031"]))[0].Id;
const token = randomBytes(32).toString("hex");
const password = randomBytes(32).toString("hex");
const inboundSecret = randomBytes(32).toString("hex");
const env = { ...inherited, NODE_ENV: "production", NERVA_IMAGE: image,
  POSTGRES_PASSWORD: password, DATABASE_URL: `postgresql://nerva:${password}@db:5432/nerva_inbox`,
  NERVA_ACCESS_TOKEN: token, NERVA_STATE_ENCRYPTION_KEY: randomBytes(32).toString("hex"),
  NERVA_ALLOW_EXTERNAL_WRITES: "false", NERVA_LOCALFS_ROOT: "/var/lib/nerva/artifacts",
  NERVA_EMAIL_INBOUND_SECRET: inboundSecret, NERVA_EMAIL_FORWARDING_DOMAIN: "mail.fixture.example.com",
  NERVA_BRIDGE_TOKEN: "", NERVA_BRIDGE_PAIRING_CODE: "" };

async function freePort() {
  const server = createServer();
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}
const ports = { [project]: await freePort(), [restoreProject]: await freePort() };
function compose(name, args, input) {
  assert.ok([project, restoreProject].includes(name));
  return new Promise((resolve, reject) => {
    const child = spawn("docker", ["--context", context, "compose", "--env-file", "/dev/null", "-p", name, "-f", composeFile, ...args], {
      cwd: root, env: { ...env, NERVA_HTTP_PORT: String(ports[name]) }, stdio: ["pipe", "pipe", "pipe"]
    });
    const chunks = [];
    let size = 0;
    child.stdout.on("data", chunk => {
      size += chunk.length;
      if (size > 8 * 1024 * 1024) child.kill();
      else chunks.push(chunk);
    });
    child.stderr.resume(); // Never echo daemon configuration or secret-bearing errors.
    const timer = setTimeout(() => child.kill("SIGTERM"), 120000);
    child.once("error", error => { clearTimeout(timer); reject(new Error(`Compose could not start: ${error.code}`)); });
    child.once("exit", code => {
      clearTimeout(timer);
      if (code === 0 && size <= 8 * 1024 * 1024) resolve(Buffer.concat(chunks));
      else reject(new Error(`Disposable Compose operation ${args[0]} failed; exit ${code}`));
    });
    child.stdin.on("error", () => {});
    child.stdin.end(input);
  });
}
async function request(name, route, { status = 200, authenticated = true, body, headers = {} } = {}) {
  const response = await fetch(`http://127.0.0.1:${ports[name]}${route}`, {
    method: body === undefined ? "GET" : "POST", redirect: "error", signal: AbortSignal.timeout(8000),
    headers: { ...(authenticated ? { "x-nerva-token": token } : {}), ...headers,
      ...(body === undefined ? {} : { "content-type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  assert.equal(response.status, status, `${route}: unexpected HTTP status`);
  return response.json();
}
try {
  await compose(project, ["up", "-d", "--no-build", "--pull", "never", "--wait", "--wait-timeout", "90"]);
  const version = (await compose(project, ["exec", "-T", "db", "psql", "-U", "nerva", "-d", "nerva_inbox", "-Atc", "SHOW server_version_num"])).toString().trim();
  assert.match(version, /^17\d{4}$/);
  await request(project, "/api/health", { authenticated: false });
  await request(project, "/api/inbox", { authenticated: false, status: 401 });
  assert.deepEqual(await request(project, "/api/inbox"), []);
  const setup = await request(project, "/api/connectors/email/forwarding-address", { body: { sourceAddress: "owner@example.test" } });
  const receipt = await request(project, "/api/email/inbound", { authenticated: false,
    headers: { "x-nerva-email-signature": inboundSecret }, body: {
      to: setup.forwardingAlias, from: "sender@example.test", subject: "Disposable Compose acceptance",
      text: "Synthetic data for a local encrypted backup rehearsal; no real mail was sent.", messageId: "<compose-acceptance@example.test>"
    } });
  assert.equal(receipt.ok, true);
  const items = await request(project, "/api/inbox");
  assert.equal(items.length, 1);
  const task = await request(project, "/api/tasks", { body: { inboxItemId: items[0].id } });
  await compose(project, ["restart", "app"]);
  await compose(project, ["up", "-d", "--no-build", "--pull", "never", "--wait", "--wait-timeout", "90"]);
  assert.equal((await request(project, "/api/tasks"))[0].id, task.id);
  assert.deepEqual(await request(project, "/api/inbox"), []);
  await compose(project, ["stop", "app"]);
  const backup = await compose(project, ["exec", "-T", "db", "pg_dump", "-U", "nerva", "-d", "nerva_inbox", "--format=custom"]);
  assert.ok(backup.length > 100);
  await compose(restoreProject, ["up", "-d", "--pull", "never", "--wait", "--wait-timeout", "90", "db"]);
  await compose(restoreProject, ["exec", "-T", "db", "pg_restore", "-U", "nerva", "-d", "nerva_inbox", "--no-owner", "--no-privileges", "--exit-on-error"], backup);
  await compose(restoreProject, ["up", "-d", "--no-build", "--pull", "never", "--wait", "--wait-timeout", "90"]);
  assert.equal((await request(restoreProject, "/api/tasks"))[0].id, task.id);
  assert.equal((await request(restoreProject, `/api/inbox/${items[0].id}`)).subject, "Disposable Compose acceptance");
  console.log(`PASS Docker production profile: PostgreSQL 17, auth, task persistence, restart and isolated database backup restore (${image})`);
} finally {
  // Only these random disposable project names can reach this cleanup.
  const results = await Promise.allSettled([project, restoreProject].map(name => compose(name, ["down", "--volumes", "--remove-orphans"])));
  if (results.some(result => result.status === "rejected")) throw new Error(`Disposable cleanup failed; inspect only ${project} and ${restoreProject}`);
}
