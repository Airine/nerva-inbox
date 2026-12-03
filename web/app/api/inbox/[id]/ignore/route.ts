import { ensurePostgresHydrated, ignoreInboxItem, json, notFound } from "../../../../../lib/server-store";

export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  await ensurePostgresHydrated();
  const { id } = await params;
  if (!ignoreInboxItem(id)) return notFound("Inbox item not found");
  return json({ ok: true });
}
