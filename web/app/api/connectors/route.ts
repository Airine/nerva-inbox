import { ensurePostgresHydrated, json, listConnectors } from "../../../lib/server-store";

export async function GET() {
  await ensurePostgresHydrated();
  return json(listConnectors());
}
