import { ensurePostgresHydrated, json, notFound, restoreInboxItem } from "../../../../../lib/server-store";

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  await ensurePostgresHydrated();
  const { id } = await params;
  return restoreInboxItem(id) ? json({ ok: true }) : notFound("Inbox item not found");
}
