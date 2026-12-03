import { createHash } from "node:crypto";
import PostalMime, { type Email } from "postal-mime";
import type { EmailInboundPayload } from "./server-store";

export const MAX_INBOUND_JSON_BYTES = 2 * 1024 * 1024;
export const MAX_INBOUND_MIME_BYTES = 1024 * 1024;

export class InboundEmailError extends Error {
  constructor(message: string, readonly status: 400 | 413 = 400) { super(message); }
}

export function inboundErrorResponse(message: string, status: number) {
  return Response.json({ ok: false, error: message }, {
    status,
    headers: { "cache-control": "no-store", "referrer-policy": "no-referrer", "x-content-type-options": "nosniff" }
  });
}

export async function readBoundedJSON(request: Request, timeoutMs = 10_000): Promise<unknown> {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") || "")) {
    throw new InboundEmailError("Expected application/json");
  }
  const encoding = request.headers.get("content-encoding");
  if (encoding && encoding !== "identity") throw new InboundEmailError("Encoded request bodies are not supported");
  const length = request.headers.get("content-length");
  if (length && (!/^\d+$/.test(length) || !Number.isSafeInteger(Number(length)))) throw new InboundEmailError("Invalid Content-Length");
  if (length && Number(length) > MAX_INBOUND_JSON_BYTES) throw new InboundEmailError("Inbound JSON exceeds 2 MiB", 413);
  if (!request.body) throw new InboundEmailError("Missing request body");
  const reader = request.body.getReader();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timedOut = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new InboundEmailError("Inbound body read timed out")), timeoutMs);
  });
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await Promise.race([reader.read(), timedOut]);
      if (done) break;
      size += value.byteLength;
      if (size > MAX_INBOUND_JSON_BYTES) throw new InboundEmailError("Inbound JSON exceeds 2 MiB", 413);
      chunks.push(value);
    }
    if (length && Number(length) !== size) throw new InboundEmailError("Content-Length does not match the body");
    try { return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks))); }
    catch { throw new InboundEmailError("Invalid JSON body"); }
  } catch (error) {
    void reader.cancel().catch(() => undefined);
    if (error instanceof InboundEmailError) throw error;
    throw new InboundEmailError("Unable to read inbound body");
  } finally {
    if (timer) clearTimeout(timer);
    reader.releaseLock();
  }
}

function record(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new InboundEmailError(`Invalid ${label}`);
  return value as Record<string, unknown>;
}

function stringField(value: unknown, label: string, maxBytes = 2048, header = true): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string") throw new InboundEmailError(`${label} must be a string`);
  if (Buffer.byteLength(value) > maxBytes) throw new InboundEmailError(`${label} exceeds its size limit`, 413);
  if (header && /[\r\n\0]/.test(value)) throw new InboundEmailError(`Invalid ${label}`);
  return value;
}

function mailbox(value: string | undefined, label: string, allowEmpty = false): string {
  if (allowEmpty && value === "") return value;
  if (!value || value.length > 320 || !/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/u.test(value)) throw new InboundEmailError(`Invalid ${label}`);
  return value;
}

function rawMessage(body: Record<string, unknown>): Buffer | undefined {
  if (body.rawMime !== undefined && body.rawMimeBase64 !== undefined) throw new InboundEmailError("Specify only one raw MIME encoding");
  const raw = stringField(body.rawMime, "rawMime", MAX_INBOUND_MIME_BYTES, false);
  const base64 = stringField(body.rawMimeBase64, "rawMimeBase64", Math.ceil(MAX_INBOUND_MIME_BYTES / 3) * 4, false);
  if (base64 !== undefined && (!base64 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(base64))) {
    throw new InboundEmailError("Invalid base64 MIME body");
  }
  const bytes = raw !== undefined ? Buffer.from(raw, "utf8") : base64 !== undefined ? Buffer.from(base64, "base64") : undefined;
  if (bytes && bytes.byteLength > MAX_INBOUND_MIME_BYTES) throw new InboundEmailError("Raw email exceeds 1 MiB", 413);
  if (bytes && !bytes.byteLength) throw new InboundEmailError("Empty raw email");
  return bytes;
}

export async function parseInboundEmail(body: unknown, cloudflare = false): Promise<EmailInboundPayload> {
  const input = record(body, "email payload");
  const raw = rawMessage(input);
  let to: string | undefined;
  let from: string | undefined;
  if (cloudflare) {
    if (input.provider !== undefined && input.provider !== "cloudflare_email_routing") throw new InboundEmailError("Invalid email provider");
    const envelope = record(input.envelope, "email envelope");
    to = mailbox(stringField(envelope.to, "envelope.to"), "envelope.to");
    from = mailbox(stringField(envelope.from, "envelope.from"), "envelope.from", true);
    if (!raw) throw new InboundEmailError("Missing raw email");
    if (input.rawSize !== undefined && (!Number.isSafeInteger(input.rawSize) || Number(input.rawSize) < 0)) throw new InboundEmailError("Invalid rawSize");
    if (Number(input.rawSize) > MAX_INBOUND_MIME_BYTES) throw new InboundEmailError("Raw email exceeds 1 MiB", 413);
    // Base64 is byte-preserving; legacy string envelopes may have been decoded by a worker.
    if (input.rawMimeBase64 !== undefined && input.rawSize !== undefined && input.rawSize !== raw.byteLength) throw new InboundEmailError("rawSize does not match MIME body");
    if (input.headers !== undefined) {
      for (const [key, value] of Object.entries(record(input.headers, "headers"))) {
        if (!/^[A-Za-z0-9-]{1,128}$/.test(key)) throw new InboundEmailError("Invalid header name");
        stringField(value, "header value", 16_384, false);
      }
    }
  } else {
    to = stringField(input.to, "to") ?? stringField(input.recipient, "recipient");
    from = stringField(input.from, "from");
  }
  const subject = stringField(input.subject, "subject");
  const text = stringField(input.text, "text", MAX_INBOUND_MIME_BYTES, false);
  const html = stringField(input.html, "html", MAX_INBOUND_MIME_BYTES, false);
  const messageId = stringField(input.messageId, "messageId") ?? stringField(input.providerMessageId, "providerMessageId");
  const receivedAt = stringField(input.receivedAt, "receivedAt", 128);
  if (receivedAt && !Number.isFinite(Date.parse(receivedAt))) throw new InboundEmailError("Invalid receivedAt");
  if (!raw && text === undefined && html === undefined) throw new InboundEmailError("Missing email content");
  if (Buffer.byteLength(text || "") + Buffer.byteLength(html || "") > MAX_INBOUND_MIME_BYTES) throw new InboundEmailError("Email content exceeds 1 MiB", 413);
  let parsed: Email | undefined;
  if (raw) {
    try {
      parsed = await PostalMime.parse(raw, { maxNestingDepth: 20, maxHeadersSize: 64 * 1024, maxPartCount: 100, maxRfc822NestingDepth: 3, maxForwardedAddresses: 100 });
    } catch {
      throw new InboundEmailError("Invalid MIME email or parser safety limit exceeded");
    }
    if (!parsed.headers.length) throw new InboundEmailError("Raw email has no valid headers");
  }
  const parsedSender = parsed?.from?.address
    ? parsed.from.name ? `${parsed.from.name} <${parsed.from.address}>` : parsed.from.address
    : undefined;
  const recipient = mailbox(to ?? parsed?.to?.find(address => address.address)?.address, "recipient");
  const decodedSubject = parsed?.subject ?? subject ?? "Forwarded email";
  const decodedText = parsed?.text ?? text ?? "";
  const decodedHTML = parsed?.html ?? html ?? "";
  stringField(decodedSubject, "decoded subject");
  stringField(parsedSender, "decoded sender");
  stringField(parsed?.messageId, "decoded messageId");
  if (Buffer.byteLength(decodedText) + Buffer.byteLength(decodedHTML) > MAX_INBOUND_MIME_BYTES) throw new InboundEmailError("Decoded content exceeds 1 MiB", 413);
  return {
    to: recipient,
    from: parsedSender ?? from ?? "",
    subject: decodedSubject,
    text: decodedText,
    html: decodedHTML,
    messageId: parsed?.messageId ?? messageId ?? `sha256:${createHash("sha256").update(raw ?? JSON.stringify([recipient, from, decodedSubject, decodedText, decodedHTML])).digest("hex")}`,
    receivedAt: receivedAt ? new Date(receivedAt).toISOString() : undefined
  };
}
