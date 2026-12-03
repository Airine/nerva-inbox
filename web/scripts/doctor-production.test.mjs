import assert from "node:assert/strict";
import test from "node:test";
import { runDoctor, validateProductionEnvironment } from "./doctor-production.mjs";

const valid = {
  NODE_ENV: "production",
  DATABASE_URL: "postgresql://nerva:nonproduction-test-password@db:5432/nerva_test",
  NERVA_ACCESS_TOKEN: "test-access-012345678901234567890123456789",
  NERVA_STATE_ENCRYPTION_KEY: "ab".repeat(32),
  NERVA_LOCALFS_ROOT: "/var/lib/nerva/artifacts",
  NERVA_ALLOW_EXTERNAL_WRITES: "false"
};

test("minimal single-owner production configuration validates without optional connectors", () => {
  const result = validateProductionEnvironment(valid);
  assert.deepEqual(result.errors, []);
  assert.equal(result.warnings.length, 2);
});

test("required settings and placeholder secrets fail closed without leaking values", () => {
  for (const name of Object.keys(valid)) {
    const env = { ...valid };
    delete env[name];
    assert.ok(validateProductionEnvironment(env).errors.length > 0, name);
  }
  for (const value of ["nerva-local-dev", "REPLACE_WITH_RANDOM_ACCESS_TOKEN", "short", " with-spaces-012345678901234567890123456 "]) {
    const result = validateProductionEnvironment({ ...valid, NERVA_ACCESS_TOKEN: value });
    assert.ok(result.errors.some(error => error.includes("NERVA_ACCESS_TOKEN")));
    assert.ok(!JSON.stringify(result).includes(value));
  }
});

test("development persistence and temporary artifact paths are rejected", () => {
  assert.ok(validateProductionEnvironment({ ...valid, NERVA_DISABLE_POSTGRES: "1" }).errors.length);
  for (const root of ["artifacts", "/tmp", "/tmp/nerva", "/var/tmp/nerva", "/var/lib/../../tmp/nerva"]) {
    assert.ok(validateProductionEnvironment({ ...valid, NERVA_LOCALFS_ROOT: root }).errors.length, root);
  }
});

test("database connection format and placeholder credentials are checked", () => {
  for (const url of ["", "https://db.example.com/nerva", "postgres://db", "postgres://nerva:REPLACE_WITH_PASSWORD@db/nerva"]) {
    assert.ok(validateProductionEnvironment({ ...valid, DATABASE_URL: url }).errors.length, url);
  }
});

test("configured capabilities require distinct strong secrets", () => {
  for (const name of ["NERVA_EMAIL_INBOUND_SECRET", "NERVA_BRIDGE_TOKEN", "NERVA_BRIDGE_PAIRING_CODE"]) {
    assert.ok(validateProductionEnvironment({ ...valid, [name]: "short" }).errors.length, name);
    assert.ok(validateProductionEnvironment({ ...valid, [name]: valid.NERVA_ACCESS_TOKEN }).errors.length, name);
  }
});

test("external writes stay blocked pending connector acceptance and local RPA cannot override the safety switch", () => {
  assert.ok(validateProductionEnvironment({ ...valid, NERVA_ALLOW_EXTERNAL_WRITES: "1" }).errors.length);
  assert.ok(validateProductionEnvironment({ ...valid, NERVA_LOCAL_RPA_ALLOW_SEND: "1" }).errors.length);
  const result = validateProductionEnvironment({ ...valid, NERVA_ALLOW_EXTERNAL_WRITES: "true" });
  assert.ok(result.errors.some(error => error.includes("NERVA_ALLOW_EXTERNAL_WRITES")));
});

test("snapshot encryption requires a 256-bit hex key", () => {
  for (const key of ["short", "z".repeat(64), "a".repeat(63), "a".repeat(65)]) {
    assert.ok(validateProductionEnvironment({ ...valid, NERVA_STATE_ENCRYPTION_KEY: key }).errors.length);
  }
});

test("enabling inbound email requires a valid production forwarding domain", () => {
  const env = { ...valid, NERVA_EMAIL_INBOUND_SECRET: "fixture-".repeat(5) };
  for (const domain of ["", "REPLACE_WITH_DOMAIN", "example.com", "mail.example.com", "inbox.test", "https://mail.acme.io", "mail.acme.io:443", "127.0.0.1", "-mail.acme.io", "mail.acme.io/path"]) {
    assert.ok(validateProductionEnvironment({ ...env, NERVA_EMAIL_FORWARDING_DOMAIN: domain }).errors.length, domain);
  }
  assert.deepEqual(validateProductionEnvironment({ ...env, NERVA_EMAIL_FORWARDING_DOMAIN: "mail.acme.io" }).errors, []);
});

test("public readiness probes do not transmit owner credentials and do not follow redirects", async t => {
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url.href, "https://health.example.test/api/health");
    const headers = new Headers(options.headers);
    assert.equal(headers.get("x-nerva-token"), null);
    assert.equal(headers.get("authorization"), null);
    assert.equal(options.redirect, "error");
    return new Response(JSON.stringify({ status: "ready" }), { status: 200 });
  });
  assert.equal(await runDoctor(valid, ["--check-health", "--base-url", "https://health.example.test"]), 0);
});
