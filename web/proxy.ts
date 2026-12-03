import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { hasDataAccess, unauthorizedApiResponse } from "./lib/access-gate";

const EXTERNAL_SECRET_ROUTES = [
  "/api/email/inbound",
  "/api/email/inbound/cloudflare",
  "/api/bridge/local-automation"
];

export function proxy(request: NextRequest) {
  const next = () => {
    const response = NextResponse.next();
    response.headers.set("cache-control", "no-store");
    response.headers.set("referrer-policy", "no-referrer");
    response.headers.set("x-content-type-options", "nosniff");
    response.headers.set("x-frame-options", "DENY");
    return response;
  };
  if (!request.nextUrl.pathname.startsWith("/api/")) return next();
  if (request.nextUrl.pathname === "/api/health" && ["GET", "HEAD"].includes(request.method)) return next();
  if (hasDataAccess(request)) return next();
  if (EXTERNAL_SECRET_ROUTES.some((route) => request.nextUrl.pathname === route || request.nextUrl.pathname.startsWith(`${route}/`))) {
    return next();
  }
  return unauthorizedApiResponse(request);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"]
};
