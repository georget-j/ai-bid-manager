import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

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

// Platform-operator-only page prefixes (global system config) — others redirect to /.
// NOTE: /clients is org-scoped data, NOT operator-only — it's accessible to org members.
const OPERATOR_PAGES = ["/sources", "/admin", "/grant-sources", "/posted-jobs"];

function computeIsOperator(email: string): boolean {
  const adminEmails = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim())
    .filter(Boolean);
  if (adminEmails.length === 0) {
    // No list configured: allow in dev/test only, never in production
    return process.env.NODE_ENV !== "production";
  }
  return adminEmails.includes(email);
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  let response = NextResponse.next({ request });

  // Static assets and Next internals — skip entirely
  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/favicon") ||
    pathname.includes(".")
  ) {
    return response;
  }

  const isApi = pathname.startsWith("/api/");
  const isPublicApi = PUBLIC_API.some((p) => pathname.startsWith(p));
  const isPublicPage = PUBLIC_PAGES.some((p) => pathname.startsWith(p));

  if (isPublicApi || isPublicPage) return response;

  // CSRF: reject cross-origin state-changing API requests in non-demo mode
  if (
    isApi &&
    !DEMO_MODE &&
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

  // Demo mode bypasses auth for both pages and API routes
  if (DEMO_MODE) return response;

  // Verify Supabase session
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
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

  if (!user) {
    // API calls still require an established session. Page visits silently
    // create a private guest session, so shared links never show a login wall.
    if (isApi) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const guestUrl = new URL("/api/auth/guest", request.url);
    const redirectTo = `${pathname}${request.nextUrl.search}`;
    guestUrl.searchParams.set("redirectTo", redirectTo);
    return NextResponse.redirect(guestUrl);
  }

  // ── Platform-operator enforcement ──────────────────────────────────────────
  const isOperator = computeIsOperator(user.email ?? "");

  // Block non-operators from operator-only page routes
  if (!isOperator && OPERATOR_PAGES.some((p) => pathname.startsWith(p))) {
    return NextResponse.redirect(new URL("/", request.url));
  }

  // Plain (JS-readable) cookies so the client sidebar can render role-aware nav
  // without a round-trip. UI hints only — the redirect above + server-side
  // requireOrgRole/requireOperator are the real security boundaries.
  const cookieOpts = {
    httpOnly: false,
    sameSite: "lax" as const,
    path: "/",
    secure: process.env.NODE_ENV === "production",
  };
  response.cookies.set("x-is-operator", isOperator ? "1" : "0", cookieOpts);

  // Org role drives org-scoped nav (Team, etc.). Look it up for page requests only
  // (the sidebar needs it; API handlers use getRequestOrgRole directly).
  if (!isApi) {
    const { data: membership } = await supabase
      .from("org_memberships")
      .select("role")
      .eq("user_id", user.id)
      .limit(1)
      .maybeSingle();
    response.cookies.set("x-org-role", membership?.role ?? "", cookieOpts);
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
