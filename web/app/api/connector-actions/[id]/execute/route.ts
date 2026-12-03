import { ensurePostgresHydrated, executeConnectorAction, json, notFound } from "../../../../../lib/server-store";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  await ensurePostgresHydrated();
  const { id } = await context.params;
  const override = await request.json().catch(() => undefined);
  const result = await executeConnectorAction(id, override);
  if (!result) return notFound("Connector action not found");
  if ("httpStatus" in result) return json(result, { status: result.httpStatus });
  return json(result);
}
