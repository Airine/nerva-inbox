import { ensurePostgresHydrated, json, notFound, updateTask } from "../../../../lib/server-store";
import type { Task } from "../../../../lib/types";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  await ensurePostgresHydrated();
  const { id } = await context.params;
  const patch = (await request.json().catch(() => ({}))) as Partial<Pick<Task, "status">>;
  if (!patch || !["todo", "in_progress", "waiting", "done"].includes(patch.status ?? "")) return json({ error: "Invalid task status" }, { status: 400 });
  const task = updateTask(id, patch);
  if (!task) return notFound("Task not found");
  return json(task);
}
