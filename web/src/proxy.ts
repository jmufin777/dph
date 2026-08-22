import { NextResponse, type NextRequest } from "next/server";
import { hostRequiresAuth } from "@/lib/host";

const PUBLIC = [/^\/prihlaseni(?:\/|$)/, /^\/api\/auth(?:\/|$)/, /^\/api\/health(?:\/|$)/];

export function proxy(request: NextRequest) {
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host");
  if (!hostRequiresAuth(host)) return NextResponse.next();

  const path = request.nextUrl.pathname;
  if (PUBLIC.some((re) => re.test(path))) return NextResponse.next();

  if (request.cookies.get("dph-session")?.value) return NextResponse.next();

  if (path.startsWith("/api/")) {
    return NextResponse.json({ error: "Přihlaste se." }, { status: 401 });
  }

  const url = request.nextUrl.clone();
  url.pathname = "/prihlaseni";
  url.search = "";
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|manifest.json|icons/).*)"],
};
