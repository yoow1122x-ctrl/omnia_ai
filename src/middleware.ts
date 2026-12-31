import { NextResponse, type NextRequest } from "next/server";

export async function middleware(request: NextRequest) {
  if (request.nextUrl.pathname.startsWith("/api/")) return NextResponse.next();
  const session = Boolean(
    request.cookies.get("authjs.session-token")?.value ??
    request.cookies.get("__Secure-authjs.session-token")?.value
  );
  const guest = request.cookies.get("omnia_guest")?.value === "1";
  if (request.nextUrl.pathname === "/login") {
    if (session) return NextResponse.redirect(new URL("/app", request.url));
    if (guest) return NextResponse.redirect(new URL("/app", request.url));
    return NextResponse.next();
  }
  if (!session && !guest) return NextResponse.redirect(new URL("/login", request.url));
  return NextResponse.next();
}

export const config = { matcher: ["/app/:path*", "/settings/:path*", "/login", "/register", "/forgot-password", "/reset-password", "/auth/callback", "/api/account/:path*"] };