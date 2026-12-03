import { ensurePostgresHydrated, json, listActivity } from "../../../lib/server-store";

export async function GET() {
  await ensurePostgresHydrated();
  return json(listActivity());
}
