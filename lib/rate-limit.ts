import { createHash } from "crypto";
import { NextResponse } from "next/server";
import { getServiceSupabase } from "@/lib/supabase";

type Config = { windowSeconds: number; maxRequests: number };

const LIMITS: Record<string, Config> = {
  guest: { windowSeconds: 3600, maxRequests: 30 },
  ask: { windowSeconds: 3600, maxRequests: 20 },
  upload: { windowSeconds: 3600, maxRequests: 10 },
  // A tender pack is often a dozen files.
  tender_upload: { windowSeconds: 3600, maxRequests: 60 },
  tender_upload_link: { windowSeconds: 3600, maxRequests: 60 },
  own_jobs: { windowSeconds: 3600, maxRequests: 30 },
  post_job: { windowSeconds: 3600, maxRequests: 10 },
  post_job_file: { windowSeconds: 3600, maxRequests: 60 },
  job_offer: { windowSeconds: 3600, maxRequests: 30 },
  seed: { windowSeconds: 3600, maxRequests: 3 },
  review_action: { windowSeconds: 3600, maxRequests: 30 },
  review_read: { windowSeconds: 3600, maxRequests: 120 },
  admin_write: { windowSeconds: 3600, maxRequests: 20 },
  admin_read: { windowSeconds: 3600, maxRequests: 60 },
  email_alerts: { windowSeconds: 3600, maxRequests: 10 },
  export: { windowSeconds: 3600, maxRequests: 10 },
};

function clientIP(req: Request): string {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0].trim() ??
    req.headers.get("x-real-ip") ??
    "unknown"
  );
}

/**
 * Returns a 429 NextResponse if the caller has exceeded their quota,
 * or null if the request is allowed. Fails open on DB errors so a
 * missing rate_limits table never blocks legitimate traffic.
 */
export async function checkRateLimit(
  req: Request,
  endpoint: string,
): Promise<NextResponse | null> {
  const config = LIMITS[endpoint];
  if (!config) return null;

  const ip = clientIP(req);
  const supabase = getServiceSupabase();

  const { data: allowed, error } = await supabase.rpc("check_rate_limit", {
    p_ip: ip,
    p_endpoint: endpoint,
    p_window_seconds: config.windowSeconds,
    p_max_requests: config.maxRequests,
  });

  if (error) {
    // Log prominently so the error is visible in production logs.
    // Fail open intentionally — a missing rate_limits table should not
    // block users, but the error must be investigated.
    console.error(
      "[rate-limit] FAIL-OPEN: DB error checking rate limit for",
      endpoint,
      "—",
      error.message,
    );
    return null;
  }

  if (!allowed) {
    const retryMinutes = Math.ceil(config.windowSeconds / 60);
    return NextResponse.json(
      {
        error: `Rate limit exceeded. You can make ${config.maxRequests} requests per hour on this endpoint. Try again in up to ${retryMinutes} minutes.`,
      },
      {
        status: 429,
        headers: { "Retry-After": String(config.windowSeconds) },
      },
    );
  }

  return null;
}

const ORG_LIMITS = {
  /** Times the AI may read jobs for one firm. Each costs under a penny. */
  job_fit: { windowSeconds: 3600, maxRequests: 30 },
} satisfies Record<string, Config>;

/** Counts one use by a firm. False when it has had its share, or we can't tell. */
export async function withinOrgLimit(
  orgId: string,
  limit: keyof typeof ORG_LIMITS,
): Promise<boolean> {
  const { data, error } = await getServiceSupabase().rpc("check_rate_limit", {
    p_ip: orgId,
    p_endpoint: limit,
    p_window_seconds: ORG_LIMITS[limit].windowSeconds,
    p_max_requests: ORG_LIMITS[limit].maxRequests,
  });
  if (error) console.error("[rate-limit]", limit, error.message);
  return !error && data === true;
}

/**
 * Limits on guessing at a sign-in. Unlike the others these stop everyone if the
 * count can't be read, because a guess that isn't counted is a free one.
 */
const TRY_LIMITS = {
  /** Sign-ins from one place. */
  sign_in_ip: { windowSeconds: 900, maxRequests: 40 },
  /** One person at one place. */
  sign_in_person: { windowSeconds: 900, maxRequests: 10 },
  /** One account from everywhere. High, so a stranger can't easily lock it. */
  sign_in_account: { windowSeconds: 3600, maxRequests: 100 },
  sign_up: { windowSeconds: 3600, maxRequests: 10 },
  recover: { windowSeconds: 3600, maxRequests: 10 },
  phone_code: { windowSeconds: 900, maxRequests: 8 },
  /** The current password, asked for again before a change to an account. */
  confirm_password: { windowSeconds: 900, maxRequests: 8 },
} satisfies Record<string, Config>;

type TryLimit = keyof typeof TRY_LIMITS;

const TRY_AGAIN = "Too many tries. Wait 15 minutes, then try again.";

/**
 * Counts one try against each limit. `key` says whose tries they are: a request
 * for where it came from, or text such as an email address, which is hashed.
 */
export async function tooManyTries(
  ...checks: Array<[limit: TryLimit, ...key: Array<Request | string>]>
): Promise<NextResponse | null> {
  const supabase = getServiceSupabase();
  for (const [limit, ...key] of checks) {
    const who = createHash("sha256")
      .update(
        key
          .map((k) => (typeof k === "string" ? k.toLowerCase() : clientIP(k)))
          .join("|"),
      )
      .digest("hex")
      .slice(0, 32);
    const count = () =>
      supabase.rpc("check_rate_limit", {
        p_ip: who,
        p_endpoint: limit,
        p_window_seconds: TRY_LIMITS[limit].windowSeconds,
        p_max_requests: TRY_LIMITS[limit].maxRequests,
      });
    let { data: allowed, error } = await count();
    // Two first tries at once clash. The second then finds the first's row.
    if (error?.code === "23505") ({ data: allowed, error } = await count());
    if (error) {
      console.error("[rate-limit]", limit, error.message);
      return NextResponse.json(
        { error: "We couldn't check that just now. Try again in a minute." },
        { status: 503 },
      );
    }
    if (!allowed) {
      return NextResponse.json({ error: TRY_AGAIN }, { status: 429 });
    }
  }
  return null;
}
