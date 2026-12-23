// Fetching from the government feeds, which stop answering for a while when asked
// too quickly.

export const FEED_USER_AGENT =
  process.env.PROCUREMENT_USER_AGENT ??
  "Mozilla/5.0 (compatible; AIBidManager/1.0; +https://ai-bid-manager.vercel.app)";

/** The site asked us to slow down. The walk keeps its place and carries on later. */
export class RateLimitedError extends Error {
  constructor(source: string) {
    super(`${source} asked us to slow down`);
    this.name = "RateLimitedError";
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Longest one request may spend waiting before the run gives up its turn. */
const MAX_WAIT_MS = 60_000;

/**
 * GET JSON, waiting as long as the site asks when it is rate limiting. Any other
 * failure throws. A 4xx part way through a walk is never "no more data": the last
 * page simply has no next link.
 */
export async function fetchFeedJson(
  source: string,
  url: string,
): Promise<Record<string, unknown>> {
  let waited = 0;
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, {
      headers: { Accept: "application/json", "User-Agent": FEED_USER_AGENT },
      signal: AbortSignal.timeout(30_000),
    });
    if (res.ok) return (await res.json()) as Record<string, unknown>;

    // Contracts Finder documents 403 for this, and has also been seen sending 429.
    if (res.status === 429 || res.status === 503 || res.status === 403) {
      const asked = Number(res.headers.get("Retry-After")) * 1000;
      const delay = asked > 0 ? asked : 2_000 * 2 ** attempt;
      if (waited + delay > MAX_WAIT_MS) throw new RateLimitedError(source);
      waited += delay;
      await sleep(delay);
      continue;
    }

    // The reason is in the body, not in statusText.
    const body = await res.text().catch(() => "");
    throw new Error(
      `${source} API returned ${res.status}: ${res.statusText}${
        body ? ` — ${body.slice(0, 200).replace(/\s+/g, " ")}` : ""
      }`,
    );
  }
}
