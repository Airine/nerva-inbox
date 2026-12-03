import { ensurePostgresHydrated, getMemory, json, patchMemory } from "../../../lib/server-store";

export async function GET() {
  await ensurePostgresHydrated();
  return json(getMemory());
}

export async function PATCH(request: Request) {
  await ensurePostgresHydrated();
  return json(await patchMemory(request));
}
