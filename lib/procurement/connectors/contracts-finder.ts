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

const PAGE_SIZE = 100;

/**
 * Where to read next after a page with no next link. The feed leaves the link out
 * whenever a page is short, and one notice it can't show makes a page short, so a
 * missing link isn't the end of the list. Past the real end the page is empty.
 */
function pageAfterShortPage(
  fetchUrl: string,
  items: AnyRecord[],
): string | null {
  const url = new URL(fetchUrl);
  const cursor = url.searchParams.get("cursor");
  if (cursor) {
    // Base64 of "publishedFrom=…|publishedTo=…|limit=100|nextCursor=789867",
    // where the number falls by one page each time.
    const place = Buffer.from(cursor, "base64").toString("utf8");
    const at = /nextCursor=(\d+)/.exec(place);
    if (!at) return null;
    const size = Number(url.searchParams.get("limit")) || PAGE_SIZE;
    const next = Number(at[1]) - size;
    if (next <= 0) return null;
    url.searchParams.set(
      "cursor",
      Buffer.from(place.replace(at[0], `nextCursor=${next}`)).toString(
        "base64",
      ),
    );
    return url.toString();
  }

  // The first page has no number to count from, so ask for older notices by date.
  // Only when nearly full: most first pages are short because little is new.
  if (items.length < PAGE_SIZE / 2) return null;
  const oldest = Math.min(
    ...items.map((i) => Date.parse(i.date)).filter((t) => !Number.isNaN(t)),
  );
  if (!Number.isFinite(oldest)) return null;
  url.searchParams.set("publishedTo", new Date(oldest).toISOString());
  return url.toString() === fetchUrl ? null : url.toString();
}

export const contractsFinderConnector: ProcurementSourceConnector = {
  sourceName: "contracts-finder",
  displayName: "Contracts Finder",
  baseUrl: BASE_URL,
  parserVersion: "3", // who won, and what the contract is worth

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
            url.searchParams.set("limit", String(Math.min(limit, PAGE_SIZE)));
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

    const nextCursor: string | null =
      rawItems.length > 0
        ? (payload.links?.next ??
          pageAfterShortPage(fetchUrl, rawItems as AnyRecord[]))
        : null;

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
