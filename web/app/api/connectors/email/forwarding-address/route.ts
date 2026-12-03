import { createEmailForwardingAddress, ensurePostgresHydrated, json } from "../../../../../lib/server-store";

export async function POST(request: Request) {
  await ensurePostgresHydrated();
  try {
    const body = (await request.json().catch(() => ({}))) as { sourceAddress?: string };
    return json(createEmailForwardingAddress({ sourceAddress: body.sourceAddress }));
  } catch (error) {
    return json(
      {
        error: error instanceof Error ? error.message : "Unable to create forwarding alias"
      },
      { status: 400 }
    );
  }
}
