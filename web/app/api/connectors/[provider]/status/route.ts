import { ensurePostgresHydrated, getConnectorStatusWithReadiness, json, notFound } from "../../../../../lib/server-store";
import type { Connector } from "../../../../../lib/types";

export async function GET(_request: Request, context: { params: Promise<{ provider: string }> }) {
  await ensurePostgresHydrated();
  const { provider } = await context.params;
  const result = await getConnectorStatusWithReadiness(provider as Connector);
  if (!result) return notFound("Connector provider not found");
  return json(result);
}
