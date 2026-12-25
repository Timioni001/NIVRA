import { NextResponse, type NextRequest } from "next/server";

/** Sends a visitor with no session to sign in first. Whether a session is valid is decided by the API on every call. */
export function proxy(req: NextRequest) {
  if (req.cookies.has("nivra_session")) return NextResponse.next();
  const to = new URL("/login", req.url);
  to.searchParams.set("next", req.nextUrl.pathname + req.nextUrl.search);
  return NextResponse.redirect(to);
}
export const config = { matcher: ["/app/:path*"] };
