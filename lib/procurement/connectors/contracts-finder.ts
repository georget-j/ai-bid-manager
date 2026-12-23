import type {
  ProcurementSourceConnector,
  FetchSinceParams,
  SourceFetchResult,
  NormalizedOpportunity,
} from "../types";
import { fetchFeedJson } from "@/lib/catalog/feed";
import { normalizeOcdsRelease } from "../normalizers/ocds";

const BASE_URL =
  process.env.CONTRACTS_FINDER_BASE_URL ??
  "https://www.contractsfinder.service.gov.uk";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyRecord = Record<string, any>;

export const contractsFinderConnector: ProcurementSourceConnector = {
  sourceName: "contracts-finder",
  displayName: "Contracts Finder",
  baseUrl: BASE_URL,
  parserVersion: "2", // CPV codes on items, and where the work is

  async fetchSince({
    from,
    to,
    cursor,
    limit = 100,
  }: FetchSinceParams): Promise<SourceFetchResult> {
    // The CF OCDS API returns an opaque cursor URL in links.next.
    // On subsequent pages, use that URL directly rather than rebuilding it —
    // the cursor encodes server-side state (publishedTo timestamp + offset)
    // that cannot be reconstructed from a numeric offset.
    const fetchUrl =
      cursor && cursor.startsWith("http")
        ? cursor
        : (() => {
            const url = new URL(`${BASE_URL}/Published/Notices/OCDS/Search`);
            // Unknown parameters are ignored rather than refused, so a wrong name
            // here silently returns everything. Check a change against the docs:
            // /apidocumentation/Notices/1/GET-Published-Notice-OCDS-Search
            url.searchParams.set("publishedFrom", from.toISOString());
            url.searchParams.set("publishedTo", to.toISOString());
            // The OCDS Search API paginates with `limit` (max/default 100; the old
            // `size` param is silently ignored). It 400s anything over 100, so
            // clamp regardless of a misconfigured PROCUREMENT_SYNC_LIMIT.
            url.searchParams.set("limit", String(Math.min(limit, 100)));
            return url.toString();
          })();

    const payload = (await fetchFeedJson(
      "Contracts Finder",
      fetchUrl,
    )) as AnyRecord;

    const rawItems: unknown[] = Array.isArray(payload.releases)
      ? payload.releases
      : Array.isArray(payload.notices)
        ? (payload.notices as AnyRecord[]).flatMap((n) =>
            Array.isArray(n.releases) ? n.releases : [n],
          )
        : Array.isArray(payload.results)
          ? payload.results
          : Array.isArray(payload)
            ? payload
            : [];

    // The presence of links.next signals more pages — but stop if a page came
    // back empty even with a stale next link.
    const nextCursor: string | null =
      rawItems.length > 0 ? (payload.links?.next ?? null) : null;

    return {
      sourceName: "contracts-finder",
      rawItems,
      nextCursor,
      fetchedAt: new Date().toISOString(),
      hasMore: Boolean(nextCursor),
    };
  },

  async normalize(raw: unknown): Promise<NormalizedOpportunity[]> {
    return [normalizeOcdsRelease(raw, "contracts-finder")];
  },
};
