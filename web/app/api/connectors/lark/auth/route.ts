import { ensurePostgresHydrated, json, startLarkAuth } from "../../../../../lib/server-store";

export async function POST(request: Request) {
  await ensurePostgresHydrated();
  const body = await request.json().catch(() => undefined);
  try {
    const result = await startLarkAuth(body);
    return json(result);
  } catch (error) {
    return json({
      provider: "lark",
      status: "failed",
      error: error instanceof Error ? error.message : "Failed to start Lark authorization"
    }, { status: 502 });
  }
}
