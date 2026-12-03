import { ensurePostgresHydrated, json, recordLocalAutomationWorkerHeartbeat, verifyBridgeRequest } from "../../../../../lib/server-store";

export async function POST(request: Request) {
  if (!verifyBridgeRequest(request)) return Response.json({ error: "Unauthorized bridge request" }, { status: 401, headers: { "Cache-Control": "no-store" } });
  await ensurePostgresHydrated();
  const body = await request.json().catch(() => ({}));
  return json(recordLocalAutomationWorkerHeartbeat({
    event: typeof body.event === "string" ? body.event : "heartbeat",
    runId: typeof body.runId === "string" ? body.runId : undefined,
    executor: typeof body.executor === "string" ? body.executor : undefined,
    preflight: body.preflight && typeof body.preflight === "object" ? body.preflight : undefined
  }));
}
