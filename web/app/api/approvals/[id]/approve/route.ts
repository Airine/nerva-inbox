import { approve, ensurePostgresHydrated, json, notFound } from "../../../../../lib/server-store";

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  await ensurePostgresHydrated();
  const { id } = await context.params;
  const approval = approve(id, true);
  if (!approval) return notFound("Approval not found");
  return json(approval);
}
