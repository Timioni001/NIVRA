import { NextResponse, type NextRequest } from "next/server";

/** Sends a visitor with no session to sign in first. Whether a session is valid is decided by the API on every call. */
export function proxy(req: NextRequest) {
  // Hackathon demo mode (NIVRA_DEMO_OPEN=1): no sign-in wall — everyone
  // reaches the app directly. The API answers unauthenticated requests as
  // the Demo Org's owner; see demoActor in src/control/auth.ts.
  if (process.env.NIVRA_DEMO_OPEN === "1" || process.env.NIVRA_DEMO_OPEN === "true") return NextResponse.next();
  if (req.cookies.has("nivra_session")) return NextResponse.next();
  const to = new URL("/login", req.url);
  to.searchParams.set("next", req.nextUrl.pathname + req.nextUrl.search);
  return NextResponse.redirect(to);
}
export const config = { matcher: ["/app/:path*"] };
