import { ensurePostgresHydrated, json, listLocalAutomationRuns, startLocalAutomationRun } from "../../../../lib/server-store";

export async function GET(request: Request) {
  await ensurePostgresHydrated();
  const url = new URL(request.url);
  const status = url.searchParams.get("status");
  const limit = Number(url.searchParams.get("limit") || 20);
  return json(listLocalAutomationRuns({ status, limit }));
}

export async function POST(request: Request) {
  await ensurePostgresHydrated();
  const input = await request.json().catch(() => ({}));
  const result = await startLocalAutomationRun(input);
  if ("httpStatus" in result) return json(result, { status: result.httpStatus });
  return json(result);
}
