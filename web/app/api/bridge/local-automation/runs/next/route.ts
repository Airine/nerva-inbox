import { ensurePostgresHydrated, json, nextLocalAutomationRunForBridge, verifyBridgeRequest } from "../../../../../../lib/server-store";

export async function GET(request: Request) {
  if (!verifyBridgeRequest(request)) return Response.json({ error: "Unauthorized bridge request" }, { status: 401, headers: { "Cache-Control": "no-store" } });
  await ensurePostgresHydrated();
  const url = new URL(request.url);
  const allowSend = url.searchParams.get("allowSend");
  const runId = url.searchParams.get("runId") || undefined;
  const run = nextLocalAutomationRunForBridge({
    runId,
    allowSend: allowSend === "0" || allowSend === "false" ? false : undefined
  });
  if (!run) return new Response(null, { status: 204 });
  return json(run);
}
