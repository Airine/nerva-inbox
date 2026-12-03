import { ensurePostgresHydrated, json, listInbox } from "../../../lib/server-store";

export async function GET() {
  await ensurePostgresHydrated();
  return json(listInbox());
}
