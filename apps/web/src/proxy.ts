/**
 * Runs on the Next.js server BEFORE a page renders (Next 16 renamed middleware.ts to proxy.ts).
 *
 * It only answers one question: "does this browser look logged in?", by checking for the
 * `sg_session` marker cookie that the API sets at web login. If not, send the visitor to
 * /login straight away instead of flashing a protected page first.
 *
 * This is a UX convenience, NOT security: the cookie holds no secret and anyone can create
 * it. Every API request is still checked by the API itself.
 */
import { NextResponse, type NextRequest } from "next/server";

const SESSION_MARKER = "sg_session";

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const looksLoggedIn = request.cookies.has(SESSION_MARKER);

  if (pathname === "/login") {
    // Already logged in? Skip the login form.
    return looksLoggedIn ? NextResponse.redirect(new URL("/", request.url)) : NextResponse.next();
  }

  if (!looksLoggedIn) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", pathname + search);
    return NextResponse.redirect(loginUrl);
  }
  return NextResponse.next();
}

export const config = {
  // Everything except the API (proxied to Express), Next's own files, and static assets.
  matcher: ["/((?!api/|_next/|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
