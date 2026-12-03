import { ensurePostgresHydrated, getAgentRun, json, notFound } from "../../../../../lib/server-store";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  await ensurePostgresHydrated();
  const { id } = await context.params;
  const run = getAgentRun(id);
  if (!run) return notFound("Agent run not found");
  return json(run);
}
