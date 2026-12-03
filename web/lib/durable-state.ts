import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { Pool, type PoolClient } from "pg";

type Envelope = { version: 1; iv: string; tag: string; ciphertext: string };

// This snapshot backend deliberately supports one process per database. A lost
// session is fatal: reacquiring without reloading could overwrite newer state.
export class DurableState {
  private pool: Pool;
  private client?: PoolClient;
  private failed = false;
  private key?: Buffer;

  constructor(connectionString: string, encryptionKey?: string) {
    if (encryptionKey && !/^[a-f0-9]{64}$/i.test(encryptionKey)) {
      throw new Error("NERVA_STATE_ENCRYPTION_KEY must be 64 hexadecimal characters");
    }
    this.key = encryptionKey ? Buffer.from(encryptionKey, "hex") : undefined;
    this.pool = new Pool({ connectionString, max: 1, connectionTimeoutMillis: 5000,
      query_timeout: 5000, statement_timeout: 5000, keepAlive: true });
    this.pool.on("error", () => { this.failed = true; });
  }

  assertHealthy() {
    if (this.failed || !this.client) throw new Error("Durable state unavailable; restart required");
  }

  async load<T>(): Promise<T | undefined> {
    if (this.client || this.failed) throw new Error("Durable state already initialized or failed");
    const client = await this.pool.connect();
    try {
      client.on("error", () => { this.failed = true; });
      const lock = await client.query<{ locked: boolean }>(
        "select pg_try_advisory_lock(1852143201, 1) as locked"
      );
      if (!lock.rows[0]?.locked) throw new Error("Another Nerva process owns this database");
      await client.query(`create table if not exists nerva_state_snapshots (
        key text primary key, value jsonb not null, updated_at timestamptz not null default now()
      )`);
      const result = await client.query<{ value: T | Envelope }>(
        "select value from nerva_state_snapshots where key = $1", ["runtime"]
      );
      const value = result.rows[0]?.value;
      let decoded: T | undefined;
      if (value && typeof value === "object" && "ciphertext" in value) {
        if (!this.key) throw new Error("Encryption key is required to restore state");
        const envelope = value as Envelope;
        if (envelope.version !== 1) throw new Error("Unsupported state envelope version");
        const decipher = createDecipheriv("aes-256-gcm", this.key, Buffer.from(envelope.iv, "base64"));
        decipher.setAuthTag(Buffer.from(envelope.tag, "base64"));
        decoded = JSON.parse(Buffer.concat([decipher.update(Buffer.from(envelope.ciphertext, "base64")), decipher.final()]).toString("utf8"));
      } else {
        // Legacy snapshots are read once, then encrypted by the next awaited save.
        decoded = value as T | undefined;
      }
      this.client = client;
      return decoded;
    } catch (error) {
      this.failed = true;
      client.release(true);
      throw error;
    }
  }

  async ping() {
    this.assertHealthy();
    try { await this.client!.query("select 1"); }
    catch (error) { this.failed = true; throw error; }
  }

  async save(value: unknown) {
    this.assertHealthy();
    // Serialize before yielding so later mutations cannot change this version.
    const plaintext = JSON.stringify(value);
    let encoded = plaintext;
    if (this.key) {
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", this.key, iv);
      const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
      encoded = JSON.stringify({ version: 1, iv: iv.toString("base64"),
        tag: cipher.getAuthTag().toString("base64"), ciphertext: ciphertext.toString("base64") } satisfies Envelope);
    }
    try {
      await this.client!.query(`insert into nerva_state_snapshots (key, value, updated_at)
        values ($1, $2::jsonb, now()) on conflict (key)
        do update set value = excluded.value, updated_at = now()`, ["runtime", encoded]);
    } catch (error) {
      this.failed = true;
      throw error;
    }
  }

  async close() {
    if (this.client) { this.client.release(true); this.client = undefined; }
    await this.pool.end();
  }
}
