interface Env {
  NERVA_INBOUND_URL: string;
  NERVA_EMAIL_INBOUND_SECRET: string;
}

type CloudflareEmailPayload = {
  provider: "cloudflare_email_routing";
  envelope: {
    from: string;
    to: string;
  };
  headers: Record<string, string>;
  rawMimeBase64: string;
  rawSize: number;
  receivedAt: string;
};

const MAX_EMAIL_BYTES = 1024 * 1024;
const MAX_JSON_BYTES = 2 * 1024 * 1024;

export function inboundURL(value: string): URL {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash ||
      url.pathname !== "/api/email/inbound/cloudflare" || (url.port && url.port !== "443") ||
      !url.hostname.includes(".") || /^[\d.]+$/.test(url.hostname) || url.hostname.includes(":") ||
      /(?:^|\.)(?:localhost|local|internal|trycloudflare\.com)$/.test(url.hostname)) {
    throw new Error("Invalid inbound endpoint configuration");
  }
  return url;
}

async function boundedBytes(stream: ReadableStream<Uint8Array>, maxBytes: number, timeoutMs: number): Promise<Uint8Array> {
  const reader = stream.getReader();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => { timer = setTimeout(() => reject(new Error("Read timed out")), timeoutMs); });
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await Promise.race([reader.read(), timeout]);
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) throw new Error("Size limit exceeded");
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    return bytes;
  } catch (error) {
    void reader.cancel().catch(() => undefined);
    throw error;
  } finally {
    if (timer) clearTimeout(timer);
    reader.releaseLock();
  }
}

function base64(bytes: Uint8Array): string {
  let binary = "";
  for (let offset = 0; offset < bytes.byteLength; offset += 32768) binary += String.fromCharCode(...bytes.subarray(offset, offset + 32768));
  return btoa(binary);
}

export default {
  async email(message, env): Promise<void> {
    const url = inboundURL(env.NERVA_INBOUND_URL);
    if (!env.NERVA_EMAIL_INBOUND_SECRET || env.NERVA_EMAIL_INBOUND_SECRET.length < 32) throw new Error("Inbound credentials are not configured");
    if (!Number.isSafeInteger(message.rawSize) || message.rawSize < 1 || message.rawSize > MAX_EMAIL_BYTES) {
      message.setReject("Message exceeds the supported 1 MiB email limit");
      return;
    }
    const raw = await boundedBytes(message.raw, MAX_EMAIL_BYTES, 15_000);
    if (raw.byteLength !== message.rawSize) throw new Error("Incomplete inbound email stream");
    const payload: CloudflareEmailPayload = {
      provider: "cloudflare_email_routing",
      envelope: {
        from: message.from,
        to: message.to
      },
      // MIME headers are parsed at the authenticated origin; avoid duplicating
      // arbitrary untrusted headers in the envelope.
      headers: {},
      rawMimeBase64: base64(raw),
      rawSize: message.rawSize,
      receivedAt: new Date().toISOString()
    };

    const body = JSON.stringify(payload);
    if (new TextEncoder().encode(body).byteLength > MAX_JSON_BYTES) {
      message.setReject("Message exceeds the supported delivery size");
      return;
    }
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-nerva-email-signature": env.NERVA_EMAIL_INBOUND_SECRET
      },
      body,
      redirect: "error",
      signal: AbortSignal.timeout(15_000)
    });

    if (!response.ok) {
      void response.body?.cancel();
      if ([400, 404, 413].includes(response.status)) {
        message.setReject("Recipient or message is not accepted by this inbox");
        return;
      }
      // Do not expose origin diagnostics or acknowledge a transient failure.
      throw new Error("Inbound delivery unavailable");
    }
    if (!response.body) throw new Error("Missing delivery acknowledgement");
    const acknowledgement = JSON.parse(new TextDecoder().decode(await boundedBytes(response.body, 64 * 1024, 5_000))) as { ok?: unknown };
    if (acknowledgement?.ok !== true) throw new Error("Invalid delivery acknowledgement");
  }
} satisfies ExportedHandler<Env>;
