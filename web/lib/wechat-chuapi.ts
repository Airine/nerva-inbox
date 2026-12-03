export type WechatChuAPIQRCodeInput = {
  baseUrl?: string;
  finderToken: string;
  appId?: string;
  regionId: string;
  proxyIp?: string;
  deviceType: string;
};

export type WechatChuAPIQRCodeResult =
  | {
      ok: true;
      imageBase64: string;
      appId?: string;
      raw: unknown;
    }
  | {
      ok: false;
      error: string;
      raw?: unknown;
      responseShape?: string[];
      status?: number;
    };

const defaultBaseUrl = "https://wx.chuapi.com";

export async function requestWechatLoginQRCode(input: WechatChuAPIQRCodeInput): Promise<WechatChuAPIQRCodeResult> {
  const baseUrl = (input.baseUrl || process.env.NERVA_CHUAPI_BASE_URL || defaultBaseUrl).replace(/\/+$/, "");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch(`${baseUrl}/finder/v2/api/login/getLoginQrCode`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "X-finder-TOKEN": input.finderToken
      },
      body: JSON.stringify({
        appId: input.appId ?? "",
        proxyIp: input.proxyIp ?? "",
        regionId: input.regionId,
        type: input.deviceType || "ipad"
      }),
      signal: controller.signal
    });
    const raw = await response.json().catch(() => undefined);
    if (!response.ok) {
      return { ok: false, error: `ChuAPI HTTP ${response.status}`, status: response.status, raw };
    }
    const providerCode = readProviderCode(raw);
    if (providerCode !== undefined && providerCode !== 200 && providerCode !== 0) {
      return { ok: false, error: readProviderMessage(raw) ?? `ChuAPI returned ${providerCode}`, raw };
    }
    const image = findQRImage(raw);
    if (!image) {
      return {
        ok: false,
        error: "ChuAPI response did not include a QR image",
        raw,
        responseShape: summarizeShape(raw)
      };
    }
    return {
      ok: true,
      imageBase64: normalizeQRImage(image),
      appId: findString(raw, ["appId", "appid", "deviceId"]),
      raw
    };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "ChuAPI request failed" };
  } finally {
    clearTimeout(timeout);
  }
}

function readProviderCode(raw: unknown) {
  if (!raw || typeof raw !== "object") return undefined;
  const body = raw as Record<string, unknown>;
  const code = body.ret ?? body.code ?? body.status;
  return typeof code === "number" ? code : undefined;
}

function readProviderMessage(raw: unknown) {
  if (!raw || typeof raw !== "object") return undefined;
  const body = raw as Record<string, unknown>;
  const value = body.msg ?? body.message ?? body.error;
  return typeof value === "string" ? value : undefined;
}

function findQRImage(raw: unknown): string | undefined {
  return findStringDeep(raw, [
    "qrCode",
    "qrcode",
    "qr_code",
    "qr_code_url",
    "qrUrl",
    "qrURL",
    "qrcodeUrl",
    "qrcodeURL",
    "qr",
    "qrImg",
    "qrImage",
    "qrBase64",
    "qrCodeBase64",
    "imageBase64",
    "base64",
    "img",
    "image"
  ]);
}

function findString(raw: unknown, keys: string[]): string | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const body = raw as Record<string, unknown>;
  for (const key of keys) {
    const value = body[key];
    if (typeof value === "string" && value.trim()) return value;
  }
  const data = body.data;
  if (data && typeof data === "object") {
    return findString(data, keys);
  }
  return undefined;
}

function findStringDeep(raw: unknown, keys: string[]): string | undefined {
  return findStringDeepInner(raw, new Set(keys.map((key) => key.toLowerCase())), new Set());
}

function findStringDeepInner(raw: unknown, keys: Set<string>, seen: Set<unknown>): string | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  if (seen.has(raw)) return undefined;
  seen.add(raw);
  if (Array.isArray(raw)) {
    for (const item of raw) {
      const value = findStringDeepInner(item, keys, seen);
      if (value) return value;
    }
    return undefined;
  }
  const body = raw as Record<string, unknown>;
  for (const [key, value] of Object.entries(body)) {
    if (keys.has(key.toLowerCase()) && typeof value === "string" && value.trim()) return value;
  }
  for (const value of Object.values(body)) {
    const found = findStringDeepInner(value, keys, seen);
    if (found) return found;
  }
  return undefined;
}

function summarizeShape(raw: unknown) {
  const paths: string[] = [];
  summarizeShapeInner(raw, "", paths, 0);
  return paths.slice(0, 80);
}

function summarizeShapeInner(raw: unknown, prefix: string, paths: string[], depth: number) {
  if (depth > 4 || raw === null || raw === undefined) return;
  if (Array.isArray(raw)) {
    paths.push(`${prefix || "$"}[]`);
    if (raw.length > 0) summarizeShapeInner(raw[0], `${prefix || "$"}[]`, paths, depth + 1);
    return;
  }
  if (typeof raw !== "object") {
    paths.push(prefix || "$");
    return;
  }
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === "object") {
      paths.push(path);
      summarizeShapeInner(value, path, paths, depth + 1);
    } else {
      paths.push(path);
    }
  }
}

function normalizeQRImage(value: string) {
  if (value.startsWith("data:image/") || /^https?:\/\//i.test(value) || value.startsWith("//")) return value;
  return `data:image/png;base64,${value}`;
}
