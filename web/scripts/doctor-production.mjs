import { constants } from "node:fs";
import { access } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

export function validateProductionEnvironment(env) {
  const errors = [];
  const warnings = [];
  const secretNames = ["NERVA_ACCESS_TOKEN", "NERVA_EMAIL_INBOUND_SECRET", "NERVA_BRIDGE_TOKEN", "NERVA_BRIDGE_PAIRING_CODE"];
  if (env.NODE_ENV !== "production") errors.push("NODE_ENV must be production.");
  if (!/^[a-f0-9]{64}$/i.test(env.NERVA_STATE_ENCRYPTION_KEY || "")) {
    errors.push("NERVA_STATE_ENCRYPTION_KEY must be a 64-character hex AES-256 key stored separately from database backups.");
  }
  for (const name of secretNames) {
    const value = env[name] || "";
    if (!value && name !== "NERVA_ACCESS_TOKEN") continue;
    if (value.length < 32 || value !== value.trim() || /[\r\n]/.test(value) || /replace|example|change.?me|nerva-local-dev|dev-inbound-secret/i.test(value)) {
      errors.push(`${name} must be a unique random secret of at least 32 characters, not a placeholder.`);
    }
  }
  const configuredSecrets = secretNames.filter(name => env[name]);
  if (new Set(configuredSecrets.map(name => env[name])).size !== configuredSecrets.length) {
    errors.push("Access, inbound, and bridge secrets must be different.");
  }
  if (env.NERVA_EMAIL_INBOUND_SECRET) {
    const domain = env.NERVA_EMAIL_FORWARDING_DOMAIN || "";
    const labels = domain.split(".");
    if (domain.length > 253 || labels.length < 2 || !labels.every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label)) ||
        /^\d+(\.\d+)+$/.test(domain) || /replace|placeholder|(^|\.)example\.(com|net|org)$|\.(test|invalid|localhost)$/i.test(domain)) {
      errors.push("NERVA_EMAIL_FORWARDING_DOMAIN must be the real configured mail-routing domain, without URL scheme, port, or placeholder.");
    }
  }
  try {
    const database = new URL(env.DATABASE_URL || "");
    if (!["postgres:", "postgresql:"].includes(database.protocol) || !database.hostname || !database.username || database.pathname.length < 2) {
      throw new Error("invalid database URL");
    }
    if (/replace|example|change.?me/i.test(decodeURIComponent(database.password))) {
      errors.push("DATABASE_URL contains a placeholder password.");
    }
    if (!database.password) warnings.push("DATABASE_URL has no password; ensure authentication is enforced by your database transport.");
  } catch {
    errors.push("DATABASE_URL must explicitly identify a PostgreSQL host, user, and database.");
  }
  if (env.NERVA_DISABLE_POSTGRES === "1") errors.push("PostgreSQL cannot be disabled in production.");
  const root = env.NERVA_LOCALFS_ROOT || "";
  const resolvedRoot = path.resolve(root);
  if (!root || !path.isAbsolute(root) || ["/tmp", "/var/tmp"].some(temporary => resolvedRoot === temporary || resolvedRoot.startsWith(`${temporary}/`))) {
    errors.push("NERVA_LOCALFS_ROOT must be an absolute path on persistent storage, outside temporary directories.");
  }
  if (env.NERVA_ALLOW_EXTERNAL_WRITES !== "false") {
    errors.push("NERVA_ALLOW_EXTERNAL_WRITES must remain false until real connector acceptance permits a future write-enabled release.");
  }
  if (env.NERVA_LOCAL_RPA_ALLOW_SEND === "1" && env.NERVA_ALLOW_EXTERNAL_WRITES !== "true") {
    errors.push("Local RPA sending must remain disabled while external writes are disabled.");
  }
  if (!env.NERVA_EMAIL_INBOUND_SECRET) warnings.push("Email webhook ingestion is not configured.");
  if (!env.NERVA_BRIDGE_TOKEN && !env.NERVA_BRIDGE_PAIRING_CODE) warnings.push("Remote bridge authentication is not configured.");
  return { errors, warnings };
}

export async function runDoctor(env, args) {
  const result = validateProductionEnvironment(env);
  for (const warning of result.warnings) console.warn(`WARN: ${warning}`);
  if (args.includes("--check-storage") && !result.errors.length) {
    try {
      await access(env.NERVA_LOCALFS_ROOT, constants.R_OK | constants.W_OK);
    } catch {
      result.errors.push("Artifact storage is missing or not readable/writable by the runtime user.");
    }
  }
  if (args.includes("--check-health") && !result.errors.length) {
    try {
      const index = args.indexOf("--base-url");
      const base = index < 0 ? "http://127.0.0.1:3100" : args[index + 1];
      const endpoint = new URL("/api/health", base);
      if (!["http:", "https:"].includes(endpoint.protocol) || endpoint.username || endpoint.password) throw new Error("invalid endpoint");
      if (endpoint.protocol !== "https:" && !["localhost", "127.0.0.1", "[::1]"].includes(endpoint.hostname)) {
        throw new Error("health checks over cleartext HTTP are restricted to loopback");
      }
      const response = await fetch(endpoint, {
        signal: AbortSignal.timeout(5000),
        redirect: "error"
      });
      if (!response.ok) throw new Error("unhealthy response");
      const body = await response.json();
      if (!["ok", "ready"].includes(body.status)) throw new Error("invalid readiness payload");
    } catch {
      result.errors.push("Readiness probe failed; check the target, authentication, database, and storage without exposing secrets.");
    }
  }
  for (const error of result.errors) console.error(`FAIL: ${error}`);
  if (!result.errors.length) console.log("Production preflight passed. This does not certify connector acceptance, backups, TLS, or deployment.");
  return result.errors.length ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await runDoctor(process.env, process.argv.slice(2));
}
