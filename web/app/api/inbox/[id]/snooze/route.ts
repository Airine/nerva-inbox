import { ensurePostgresHydrated, json, notFound, snoozeInboxItem } from "../../../../../lib/server-store";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const body = await request.json().catch(() => null);
  if (typeof body?.until !== "string") return json({ error: "until must be an ISO timestamp" }, { status: 400 });
  await ensurePostgresHydrated();
  const { id } = await params;
  const result = snoozeInboxItem(id, body.until);
  if (!result) return notFound("Active inbox item not found");
  return json(result, { status: "httpStatus" in result ? result.httpStatus : 200 });
}
