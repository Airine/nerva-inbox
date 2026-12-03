import { ensurePostgresHydrated, json, pairBridge } from "../../../../lib/server-store";

export async function POST(request: Request) {
  await ensurePostgresHydrated();
  const body = (await request.json().catch(() => ({}))) as { pairingCode?: string; deviceName?: string };
  const result = pairBridge(body);
  if (!result) return json({ error: "pairingCode and deviceName are required" }, { status: 400 });
  return json(result);
}
