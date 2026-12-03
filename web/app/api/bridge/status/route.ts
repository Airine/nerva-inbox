import { ensurePostgresHydrated, getBridgeStatus, json } from "../../../../lib/server-store";

export async function GET() {
  await ensurePostgresHydrated();
  return json(getBridgeStatus());
}
