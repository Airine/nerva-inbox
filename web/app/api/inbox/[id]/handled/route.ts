import { ensurePostgresHydrated, handleInboxItemAfterExternalAction, json, notFound } from "../../../../../lib/server-store";
import type { ActionLedgerAction } from "../../../../../lib/types";

const handledActions = new Set<ActionLedgerAction>(["ignored", "read", "drafted", "sent", "archived", "converted_to_task", "delegated", "synced", "failed", "local_automation_completed"]);

function parseHandledAction(value: unknown) {
  return typeof value === "string" && handledActions.has(value as ActionLedgerAction) ? value as ActionLedgerAction : undefined;
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  await ensurePostgresHydrated();
  const { id } = await params;
  const body = await request.json().catch(() => ({}));
  // Production read/triage is not a source of provider-send receipts.
  if (process.env.NODE_ENV === "production") return json({ error: "External completion is disabled; use archive, ignore, or create task" }, { status: 403 });
  const handled = handleInboxItemAfterExternalAction(id, {
    action: parseHandledAction(body?.action),
    provider: typeof body?.provider === "string" ? body.provider : undefined,
    providerResultId: typeof body?.providerResultId === "string" ? body.providerResultId : undefined,
    actionId: typeof body?.actionId === "string" ? body.actionId : undefined,
    externalActionId: typeof body?.externalActionId === "string" ? body.externalActionId : undefined,
    runtimeRunId: typeof body?.runtimeRunId === "string" ? body.runtimeRunId : undefined,
    via: typeof body?.via === "string" ? body.via : undefined
  });
  if (!handled) return notFound("Inbox item not found");
  return json({ ok: true });
}
