import type {
  ProcurementSourceConnector,
  FetchSinceParams,
  SourceFetchResult,
  NormalizedOpportunity,
} from "../types";
import { fetchFeedJson } from "@/lib/catalog/feed";
import { normalizeOcdsRelease } from "../normalizers/ocds";

const BASE_URL =
  process.env.FIND_TENDER_BASE_URL ?? "https://www.find-tender.service.gov.uk";

// A descriptive UA — gov.uk fronting (CDN/WAF) can 400 requests from datacentre
// IPs that send no/blank User-Agent. Overridable via env.
const USER_AGENT =
  process.env.PROCUREMENT_USER_AGENT ??
  "Mozilla/5.0 (compatible; AIBidManager/1.0; +https://ai-bid-manager.vercel.app)";

const LOOKBACK_HOURS = Number(
  process.env.PROCUREMENT_SYNC_LOOKBACK_HOURS ?? "24",
);
const PAGE_LIMIT = Number(process.env.PROCUREMENT_SYNC_LIMIT ?? "100");

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyRecord = Record<string, any>;

export const findTenderConnector: ProcurementSourceConnector = {
  sourceName: "find-tender",
  displayName: "Find a Tender",
  baseUrl: BASE_URL,
  parserVersion: "2", // CPV codes on items, and where the work is

  async fetchSince({
    from,
    to,
    cursor,
    limit = PAGE_LIMIT,
  }: FetchSinceParams): Promise<SourceFetchResult> {
    // The FTS OCDS API returns an opaque cursor URL in links.next. On subsequent
    // pages we must fetch that URL DIRECTLY — re-sending it as a ?cursor= param
    // produces a malformed request the API rejects with 400.
    const fetchUrl =
      cursor && cursor.startsWith("http")
        ? cursor
        : (() => {
            const url = new URL(`${BASE_URL}/api/1.0/ocdsReleasePackages`);
            url.searchParams.set("updatedFrom", from.toISOString());
            url.searchParams.set("updatedTo", to.toISOString());
            // The API hard-caps `limit` at 100 and 400s anything larger, so clamp
            // regardless of a misconfigured PROCUREMENT_SYNC_LIMIT.
            url.searchParams.set("limit", String(Math.min(limit, 100)));
            return url.toString();
          })();

    const payload = (await fetchFeedJson(
      "Find a Tender",
      fetchUrl,
    )) as AnyRecord;

    // The API may return releases at top level or nested in packages
    const rawItems: unknown[] = Array.isArray(payload.releases)
      ? payload.releases
      : Array.isArray(payload.packages)
        ? (payload.packages as AnyRecord[]).flatMap((pkg) =>
            Array.isArray(pkg.releases) ? pkg.releases : [pkg],
          )
        : [payload];

    // Stop when a page is empty even if a stale next link is present.
    const nextCursor: string | null =
      rawItems.length > 0
        ? (payload.nextCursor ?? payload.links?.next ?? null)
        : null;

    return {
      sourceName: "find-tender",
      rawItems,
      nextCursor,
      fetchedAt: new Date().toISOString(),
      hasMore: Boolean(nextCursor),
    };
  },

  async normalize(raw: unknown): Promise<NormalizedOpportunity[]> {
    return [normalizeOcdsRelease(raw, "find-tender")];
  },
};

export interface FindTenderRecord {
  ocid: string | null;
  compiledRelease: AnyRecord | null;
  releases: AnyRecord[];
  versionedRelease: AnyRecord | null;
}

/**
 * Fetch the compiled OCDS record (full lifecycle) for one Find a Tender process
 * by OCID (`ocds-h6vhtk-…`). Read-only — powers the lifecycle timeline on the
 * opportunity profile. Returns null on any non-200 / empty / parse failure.
 */
export async function fetchFindTenderRecord(
  ocid: string,
): Promise<FindTenderRecord | null> {
  try {
    const url = `${BASE_URL}/api/1.0/ocdsRecordPackages/${encodeURIComponent(ocid)}`;
    const res = await fetch(url, {
      headers: { Accept: "application/json", "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) return null;
    const payload = (await res.json()) as AnyRecord;
    const record = Array.isArray(payload.records) ? payload.records[0] : null;
    if (!record) return null;
    return {
      ocid: record.ocid ?? ocid,
      compiledRelease: record.compiledRelease ?? null,
      releases: Array.isArray(record.releases) ? record.releases : [],
      versionedRelease: record.versionedRelease ?? null,
    };
  } catch {
    return null;
  }
}

export { LOOKBACK_HOURS, PAGE_LIMIT };
