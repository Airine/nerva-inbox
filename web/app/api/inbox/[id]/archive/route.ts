import { archiveInboxItem, ensurePostgresHydrated, json, notFound } from "../../../../../lib/server-store";

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  await ensurePostgresHydrated();
  const { id } = await context.params;
  if (!archiveInboxItem(id)) return notFound("Inbox item not found");
  const saved = await json({ ok: true });
  return saved.ok ? new Response(null, { status: 204, headers: saved.headers }) : saved;
}
