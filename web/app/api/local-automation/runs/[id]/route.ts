import { ensurePostgresHydrated, getLocalAutomationRun, json, notFound } from "../../../../../lib/server-store";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  await ensurePostgresHydrated();
  const { id } = await context.params;
  const run = getLocalAutomationRun(id);
  if (!run) return notFound("Local automation run not found");
  return json(run);
}
