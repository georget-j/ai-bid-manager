import { FEED_USER_AGENT } from "@/lib/catalog/feed";

const TIMEOUT_MS = 60_000;

/** GET, or null when there is nothing at that address. */
export async function getIfThere(url: string): Promise<Response | null> {
  const res = await fetch(url, {
    headers: { "User-Agent": FEED_USER_AGENT },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${new URL(url).host} returned ${res.status}`);
  return res;
}

export async function get(url: string): Promise<Response> {
  const res = await getIfThere(url);
  if (!res) throw new Error(`Nothing at ${url}`);
  return res;
}
