import { ensurePostgresHydrated, handleInboundEmail, json, verifyInboundEmailSignature } from "../../../../lib/server-store";
import { InboundEmailError, inboundErrorResponse, parseInboundEmail, readBoundedJSON } from "../../../../lib/inbound-email";

export async function POST(request: Request) {
  const signature = request.headers.get("x-nerva-email-signature");
  if (!verifyInboundEmailSignature(signature)) return inboundErrorResponse("Invalid or missing inbound email signature", 401);
  let body;
  try { body = await parseInboundEmail(await readBoundedJSON(request)); }
  catch (error) { return inboundErrorResponse(error instanceof InboundEmailError ? error.message : "Invalid inbound email", error instanceof InboundEmailError ? error.status : 400); }
  try { await ensurePostgresHydrated(); }
  catch { return inboundErrorResponse("Inbound email storage unavailable", 503); }
  const result = handleInboundEmail(body, signature);
  return json(result, { status: "httpStatus" in result && result.httpStatus ? result.httpStatus : 200 });
}
