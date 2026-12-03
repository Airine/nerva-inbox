import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { EventEmitter } from "node:events";
import ts from "typescript";

const root = fileURLToPath(new URL("../", import.meta.url));
const require = createRequire(import.meta.url);
function load(relative, mocks = {}, cache = new Map()) {
  const file = path.resolve(root, relative);
  if (cache.has(file)) return cache.get(file).exports;
  const module = { exports: {} };
  cache.set(file, module);
  const source = ts.transpileModule(readFileSync(file, "utf8"), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
  const localRequire = name => {
    if (name in mocks) return mocks[name];
    if (name.startsWith(".")) return load(path.resolve(path.dirname(file), name) + ".ts", mocks, cache);
    return require(name);
  };
  vm.runInThisContext(`(function(require, module, exports) { ${source}\n})`, { filename: file })(localRequire, module, module.exports);
  return module.exports;
}

const previousEnvironment = { ...process.env };
try {
  process.env.NODE_ENV = "production";
  delete process.env.NERVA_ACCESS_TOKEN;
  const gate = load("lib/access-gate.ts");
  const { NextRequest } = require("next/server");
  const request = (suffix = "", headers) => new NextRequest(`https://inbox.example/api/inbox${suffix}`, { headers });
  assert.equal(gate.hasDataAccess(request("?token=nerva-local-dev")), false);
  assert.equal(gate.unauthorizedApiResponse(request()).status, 503);
  process.env.NERVA_ACCESS_TOKEN = "too-short";
  assert.equal(gate.hasDataAccess(request("", { "x-nerva-token": "too-short" })), false);
  const token = "a".repeat(48);
  process.env.NERVA_ACCESS_TOKEN = token;
  assert.equal(gate.hasDataAccess(request(`?token=${token}`)), false);
  assert.equal(gate.hasDataAccess(request("", { "x-nerva-token": token })), true);
  assert.equal(gate.hasDataAccess(request("", { authorization: `Bearer ${token}` })), true);
  const denied = gate.unauthorizedApiResponse(request());
  assert.equal(denied.status, 401);
  assert.equal(denied.headers.get("cache-control"), "no-store");
  assert.equal(denied.headers.get("referrer-policy"), "no-referrer");
  assert.deepEqual(await denied.json(), { error: "Authentication required" });
  const { proxy } = load("proxy.ts");
  assert.equal(proxy(new NextRequest("https://inbox.example/api/health")).status, 200);
  assert.equal(proxy(new NextRequest("https://inbox.example/api/health", { method: "POST" })).status, 401);
  assert.equal(proxy(new NextRequest("https://inbox.example/")).headers.get("referrer-policy"), "no-referrer");
  console.log("PASS production auth fails closed; URL credentials rejected; responses private");

  const pagesSource = readFileSync(path.join(root, "functions/api/[[path]].js"), "utf8");
  const { onRequest } = await import(`data:text/javascript;base64,${Buffer.from(pagesSource).toString("base64")}`);
  assert.equal((await onRequest({ request: request(), env: {} })).status, 503);
  assert.equal((await onRequest({ request: request(`?token=${token}`), env: { NERVA_ACCESS_TOKEN: token } })).status, 401);
  assert.equal((await onRequest({ request: request("", { "x-nerva-token": token }), env: { NERVA_ACCESS_TOKEN: token } })).status, 503);
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => { throw new Error("offline"); };
    const unavailable = await onRequest({ request: request("", { "x-nerva-token": token }), env: { NERVA_ACCESS_TOKEN: token, NERVA_API_ORIGIN: "https://origin.example" } });
    assert.equal(unavailable.status, 502);
    assert.deepEqual(await unavailable.json(), { error: "API origin unavailable" });
    globalThis.fetch = async () => new Response(null, { status: 302, headers: { location: "https://other.example" } });
    assert.equal((await onRequest({ request: request("", { "x-nerva-token": token }), env: { NERVA_ACCESS_TOKEN: token, NERVA_API_ORIGIN: "https://origin.example" } })).status, 502);
  } finally {
    globalThis.fetch = originalFetch;
  }
  console.log("PASS Pages never defaults to development auth or demo success on origin failure");

  const safe = load("lib/safe-fetch.ts");
  for (const address of ["127.0.0.1", "0.0.0.0", "10.0.0.1", "172.31.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "198.19.0.1", "224.0.0.1", "::", "::1", "::ffff:127.0.0.1", "fc00::1", "fe80::1", "2001:db8::1", "2002:7f00:1::1", "3fff::1"]) {
    assert.equal(safe.isPublicAddress(address), false, address);
  }
  for (const address of ["1.1.1.1", "8.8.8.8", "2606:4700:4700::1111"]) assert.equal(safe.isPublicAddress(address), true, address);
  for (const url of ["http://127.1", "http://2130706433", "http://0x7f000001", "http://localhost", "http://x.localhost", "http://[::ffff:127.0.0.1]", "file:///etc/passwd", "https://user:pass@example.com", "https://example.com:8080"]) {
    assert.throws(() => safe.validatePublicURL(url), undefined, url);
  }

  function fakeFetch(responsePlan, dns = [{ address: "93.184.216.34", family: 4 }]) {
    const connections = [];
    const mockRequest = (url, options, callback) => {
      const req = new EventEmitter();
      req.destroy = error => { if (error) req.emit("error", error); req.emit("close"); };
      req.end = () => queueMicrotask(() => {
        options.lookup(url.hostname, { all: true }, (error, addresses) => {
          assert.equal(error, null);
          connections.push({ url: url.toString(), addresses });
        });
        const plan = responsePlan.shift();
        assert(plan, "unexpected network request");
        const response = new EventEmitter();
        response.statusCode = plan.status || 200;
        response.headers = plan.headers || {};
        response.destroy = error => { if (error) response.emit("error", error); req.emit("close"); };
        callback(response);
        if (plan.hang) return;
        if (!response.headers.location) {
          for (const chunk of plan.chunks || ["ok"]) response.emit("data", Buffer.from(chunk));
          response.emit("end");
        }
        req.emit("close");
      });
      return req;
    };
    return { ...load("lib/safe-fetch.ts", { "node:dns/promises": { lookup: async () => dns }, "node:http": { request: mockRequest }, "node:https": { request: mockRequest } }), connections };
  }
  const pinned = fakeFetch([{}]);
  assert.equal(await pinned.fetchPublicText("https://feed.example/"), "ok");
  assert.deepEqual(pinned.connections[0].addresses, [{ address: "93.184.216.34", family: 4 }]);
  const mixedDNS = fakeFetch([], [{ address: "93.184.216.34", family: 4 }, { address: "10.0.0.1", family: 4 }]);
  await assert.rejects(mixedDNS.fetchPublicText("https://feed.example/"), /non-public/);
  assert.equal(mixedDNS.connections.length, 0);
  const redirect = fakeFetch([{ status: 302, headers: { location: "http://169.254.169.254/latest/meta-data/" } }]);
  await assert.rejects(redirect.fetchPublicText("https://feed.example/"), /Private network/);
  assert.equal(redirect.connections.length, 1);
  await assert.rejects(fakeFetch([{ chunks: ["123", "456"] }]).fetchPublicText("https://feed.example/", { maxBytes: 4 }), /size limit/);
  await assert.rejects(fakeFetch([{ hang: true }]).fetchPublicText("https://feed.example/", { timeoutMs: 10 }), /timed out/);
  console.log("PASS SSRF IP/DNS/redirect guards, DNS pinning, body cap and timeout (offline transport)");

  const runtime = load("lib/providers/runtime-provider.ts");
  const source = { NODE_ENV: "production", HOME: "/server", NERVA_CODEX_RUNTIME_HOME: "/agent", PATH: "/bin", DATABASE_URL: "private-db", NERVA_ACCESS_TOKEN: "private-token", NERVA_EMAIL_SMTP_PASSWORD: "private-password", OPENAI_API_KEY: "server-key", NERVA_CODEX_OPENAI_API_KEY: "runtime-only-key" };
  const runtimeEnv = runtime.runtimeEnvironment(source);
  assert.deepEqual(runtimeEnv, { NODE_ENV: "production", HOME: "/agent", CODEX_HOME: "/agent/.codex", PATH: "/bin", OPENAI_API_KEY: "runtime-only-key" });
  assert.throws(() => runtime.runtimeEnvironment({ NODE_ENV: "production", HOME: "/server" }), /dedicated/);
  assert.throws(() => runtime.runtimeEnvironment({ ...source, NERVA_CODEX_RUNTIME_HOME: "/server" }), /must not use/);
  assert.throws(() => runtime.runtimeWorkingDirectory("/tmp/test", { NODE_ENV: "production" }), /isolated/);
  assert.throws(() => runtime.runtimeWorkingDirectory("/tmp/test", { NODE_ENV: "production", NERVA_CODEX_WORKDIR: process.cwd() }), /must not use/);
  assert.equal(runtime.runtimeWorkingDirectory("/tmp/test", { NODE_ENV: "development" }), "/tmp/test");
  console.log("PASS runtime credential allowlist and dedicated production home/workspace guards");
} finally {
  for (const key of Object.keys(process.env)) if (!(key in previousEnvironment)) delete process.env[key];
  Object.assign(process.env, previousEnvironment);
}
