import { connectProvider, ensurePostgresHydrated, json, notFound } from "../../../../../lib/server-store";
import type { Connector } from "../../../../../lib/types";

export async function POST(request: Request, context: { params: Promise<{ provider: string }> }) {
  await ensurePostgresHydrated();
  const { provider } = await context.params;
  const body = await request.json().catch(() => undefined);
  const result = await connectProvider(provider as Connector, body);
  if (!result) return notFound("Connector provider not found");
  if ("httpStatus" in result) return json(result, { status: result.httpStatus });
  return json(result);
}
