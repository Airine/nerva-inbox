import { ensurePostgresHydrated, json, startAgentRun } from "../../../../lib/server-store";

export async function POST(request: Request) {
  await ensurePostgresHydrated();
  const body = (await request.json().catch(() => ({}))) as { prompt?: string; context?: Record<string, unknown> };
  if (!body.prompt) return json({ error: "prompt is required" }, { status: 400 });
  return json(await startAgentRun({ prompt: body.prompt, context: body.context }), { status: 202 });
}
