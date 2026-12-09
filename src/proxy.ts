import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { ADMIN_COOKIE, verifyAdminSessionToken } from "@/lib/admin-session";

export default function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // The login page itself is public.
  if (pathname === "/admin/shesvla") {
    return NextResponse.next();
  }

  // Fails closed: with no ADMIN_PASSWORD configured, no token verifies.
  if (!verifyAdminSessionToken(request.cookies.get(ADMIN_COOKIE)?.value)) {
    return NextResponse.redirect(new URL("/admin/shesvla", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: "/admin/:path*",
};
