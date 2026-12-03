import { completeLocalAutomationRunFromBridge, ensurePostgresHydrated, json, notFound, verifyBridgeRequest } from "../../../../../../../lib/server-store";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!verifyBridgeRequest(request)) return Response.json({ error: "Unauthorized bridge request" }, { status: 401, headers: { "Cache-Control": "no-store" } });
  await ensurePostgresHydrated();
  const { id } = await context.params;
  const body = await request.json().catch(() => ({}));
  const run = completeLocalAutomationRunFromBridge(id, body);
  if (!run) return notFound("Local automation run not found");
  return json(run);
}
