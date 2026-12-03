import { createTaskFromInbox, ensurePostgresHydrated, json, listTasks, notFound } from "../../../lib/server-store";

export async function GET() {
  await ensurePostgresHydrated();
  return json(listTasks());
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  if (typeof body?.inboxItemId !== "string" || body.inboxItemId.length > 256) return json({ error: "inboxItemId is required" }, { status: 400 });
  await ensurePostgresHydrated();
  const task = createTaskFromInbox(body.inboxItemId);
  return task ? json(task) : notFound("Inbox item not found");
}
