import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, owesCode, readProof } from "@/lib/session";

// DEMO_MODE must never bypass auth in production — guard ensures accidental
// deployment with DEMO_MODE=true cannot expose data.
const DEMO_MODE =
  process.env.DEMO_MODE === "true" && process.env.NODE_ENV !== "production";

// API endpoints that never need auth
const PUBLIC_API = [
  "/api/auth",
  "/api/health",
  "/api/cron",
  // Opened from an email, where the secret in the link stands in for a session.
  "/api/email-alerts/",
  // A customer with a roof to fix has no account. Their link holds a secret too.
  "/api/post-a-job",
  "/api/my-job/",
];
// Page routes accessible without a session
const PUBLIC_PAGES = [
  "/login",
  "/auth",
  "/how-it-works",
  "/platform",
  "/industries",
  "/resources",
  "/pricing",
  "/services",
  "/contact",
  "/email-alerts/",
  "/post-a-job",
  "/my-job/",
];

// Posts that don't come from our own pages: timers, and the unsubscribe button in
// an email app. Each carries its own secret.
const FROM_ELSEWHERE = ["/api/cron", "/api/email-alerts/"];

/** Pictures and icons. Never an API route, whatever its address looks like. */
const STATIC_FILE = /\.(?:ico|png|jpe?g|svg|webp|txt|xml|webmanifest)$/;

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  let response = NextResponse.next({ request });

  // Static assets and Next internals — skip entirely
  const isApi = pathname.startsWith("/api/");
  if (pathname.startsWith("/_next") || (!isApi && STATIC_FILE.test(pathname))) {
    return response;
  }

  const isPublicApi = PUBLIC_API.some((p) => pathname.startsWith(p));
  const isPublicPage = PUBLIC_PAGES.some((p) => pathname.startsWith(p));

  // CSRF: reject cross-origin state-changing API requests in non-demo mode.
  // Signing in counts, or another site could sign someone in as somebody else.
  if (
    isApi &&
    !DEMO_MODE &&
    !FROM_ELSEWHERE.some((p) => pathname.startsWith(p)) &&
    ["POST", "PUT", "PATCH", "DELETE"].includes(request.method)
  ) {
    const origin = request.headers.get("origin");
    if (origin) {
      try {
        const originHost = new URL(origin).host;
        const requestHost = request.nextUrl.host;
        if (originHost !== requestHost) {
          return NextResponse.json(
            { error: "CSRF check failed" },
            { status: 403 },
          );
        }
      } catch {
        return NextResponse.json(
          { error: "CSRF check failed" },
          { status: 403 },
        );
      }
    }
  }

  if (isPublicApi || isPublicPage) return response;

  // Demo mode bypasses auth for both pages and API routes
  if (DEMO_MODE) return response;

  // Verify Supabase session
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookieOptions: SESSION_COOKIE,
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (cookiesToSet) => {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Where to go back to once they have signed in.
  const signInAt = (page: string) => {
    if (isApi) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const url = new URL(page, request.url);
    const here = `${pathname}${request.nextUrl.search}`;
    if (here !== "/") url.searchParams.set("next", here);
    return NextResponse.redirect(url);
  };

  // They can sign in, create an account or carry on as a guest from there. A guest
  // account is only made when someone asks, so robots don't leave empty ones.
  if (!user) return signInAt("/login");

  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (owesCode(user, readProof(session?.access_token))) {
    return signInAt("/login/code");
  }

  // Operator pages check for themselves: see requireOperatorPage.
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
