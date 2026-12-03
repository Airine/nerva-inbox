import { lookup } from "node:dns/promises";
import { request as requestHTTP } from "node:http";
import { request as requestHTTPS } from "node:https";
import { isIP } from "node:net";

/** Only globally routable unicast addresses may be fetched from untrusted feeds. */
export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) {
    const [a, b, c] = address.split(".").map(Number);
    if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && (b === 168 || (b === 0 && (c === 0 || c === 2)) || (b === 88 && c === 99))) return false;
    if (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) return false;
    if (a === 203 && b === 0 && c === 113) return false;
    return true;
  }
  if (family === 6) {
    // Restrict to global unicast. This also excludes mapped IPv4, ULA,
    // link-local, loopback, NAT64 and multicast addresses.
    const first = Number.parseInt(address.split(":")[0], 16);
    if (!Number.isFinite(first) || first < 0x2000 || first > 0x3fff) return false;
    const second = Number.parseInt(address.split(":")[1] || "0", 16);
    if (first === 0x2001 && (second < 0x200 || second === 0xdb8)) return false;
    if (first === 0x2002 || (first === 0x3fff && second <= 0x0fff)) return false;
    return true;
  }
  return false;
}

export function validatePublicURL(input: string | URL): URL {
  const url = new URL(input);
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("Only HTTP(S) URLs are allowed");
  if (url.username || url.password) throw new Error("URL credentials are not allowed");
  const hostname = url.hostname.replace(/^\[|\]$/g, "");
  if (!hostname || hostname.toLowerCase() === "localhost" || hostname.toLowerCase().endsWith(".localhost")) {
    throw new Error("Private network URLs are not allowed");
  }
  if (isIP(hostname) && !isPublicAddress(hostname)) throw new Error("Private network URLs are not allowed");
  if (url.port && url.port !== "80" && url.port !== "443") throw new Error("Nonstandard HTTP ports are not allowed");
  return url;
}

export type PublicFetchOptions = {
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
};

export async function fetchPublicText(input: string | URL, options: PublicFetchOptions = {}): Promise<string> {
  const timeoutMs = options.timeoutMs ?? 6_000;
  const maxBytes = options.maxBytes ?? 2_000_000;
  const maxRedirects = options.maxRedirects ?? 3;
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0 || !Number.isFinite(maxBytes) || maxBytes <= 0 || !Number.isInteger(maxRedirects) || maxRedirects < 0) {
    throw new Error("Invalid public fetch limits");
  }
  const deadline = Date.now() + timeoutMs;
  let url = validatePublicURL(input);
  for (let redirects = 0; redirects <= maxRedirects; redirects += 1) {
    const hostname = url.hostname.replace(/^\[|\]$/g, "");
    const addresses = isIP(hostname)
      ? [{ address: hostname, family: isIP(hostname) }]
      : await withinDeadline(lookup(hostname, { all: true, verbatim: true }), deadline);
    if (!addresses.length || addresses.some(({ address }) => !isPublicAddress(address))) {
      throw new Error("DNS resolved to a non-public address");
    }
    const result = await readPublicResponse(url, addresses[0], maxBytes, deadline);
    if (result.location) {
      if (redirects === maxRedirects) throw new Error("Too many redirects");
      url = validatePublicURL(new URL(result.location, url));
      continue;
    }
    return result.text;
  }
  throw new Error("Too many redirects");
}

function withinDeadline<T>(promise: Promise<T>, deadline: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const remaining = deadline - Date.now();
    if (remaining <= 0) return reject(new Error("Public fetch timed out"));
    const timer = setTimeout(() => reject(new Error("Public fetch timed out")), remaining);
    promise.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

function readPublicResponse(url: URL, address: { address: string; family: number }, maxBytes: number, deadline: number): Promise<{ text: string; location?: string }> {
  return new Promise((resolve, reject) => {
    const remaining = deadline - Date.now();
    if (remaining <= 0) return reject(new Error("Public fetch timed out"));
    const request = url.protocol === "https:" ? requestHTTPS : requestHTTP;
    const req = request(url, {
      method: "GET",
      agent: false,
      headers: { accept: "text/*, application/xml, application/rss+xml, application/atom+xml", "accept-encoding": "identity", "user-agent": "NervaInbox/1.0" },
      // Pin the validated DNS result; never resolve the host again at connect time.
      lookup: (_hostname, lookupOptions, callback) => {
        if (lookupOptions.all) callback(null, [address]);
        else callback(null, address.address, address.family);
      }
    }, response => {
      const status = response.statusCode ?? 0;
      if ([301, 302, 303, 307, 308].includes(status) && response.headers.location) {
        response.destroy();
        resolve({ text: "", location: response.headers.location });
        return;
      }
      if (status < 200 || status >= 300) {
        response.destroy();
        reject(new Error(`Public fetch returned HTTP ${status}`));
        return;
      }
      if (response.headers["content-encoding"] && response.headers["content-encoding"] !== "identity") {
        response.destroy();
        reject(new Error("Compressed public fetch responses are not supported"));
        return;
      }
      if (Number(response.headers["content-length"]) > maxBytes) {
        response.destroy();
        reject(new Error("Public fetch response exceeds size limit"));
        return;
      }
      const chunks: Buffer[] = [];
      let size = 0;
      response.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > maxBytes) {
          response.destroy(new Error("Public fetch response exceeds size limit"));
          return;
        }
        chunks.push(chunk);
      });
      response.on("end", () => resolve({ text: Buffer.concat(chunks).toString("utf8") }));
      response.on("error", reject);
      response.on("aborted", () => reject(new Error("Public fetch response aborted")));
    });
    const timer = setTimeout(() => req.destroy(new Error("Public fetch timed out")), remaining);
    req.on("error", reject);
    req.on("close", () => clearTimeout(timer));
    req.end();
  });
}
