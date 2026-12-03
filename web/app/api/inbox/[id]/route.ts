import { ensurePostgresHydrated, getInboxEvidence, getInboxItemWithEnrichment, json, notFound } from "../../../../lib/server-store";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  await ensurePostgresHydrated();
  const { id } = await context.params;
  const item = await getInboxItemWithEnrichment(id);
  if (!item) return notFound("Inbox item not found");
  return json({
    ...item,
    thread: [
      { id: `${id}-thread-1`, authorName: item.from?.name ?? item.connectorContext?.sender ?? item.source.toUpperCase(), body: item.originalText ?? item.summary, createdAt: item.connectorContext?.receivedAt ?? null }
    ],
    ...getInboxEvidence(id)
  });
}
