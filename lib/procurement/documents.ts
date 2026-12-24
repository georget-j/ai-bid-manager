import { isSitePage } from "@/lib/buyer-sites";
import type { NormalizedDocument } from "./types";

type DocSource = {
  documents?: NormalizedDocument[] | null;
  raw_json?: unknown;
};

/**
 * Collect the de-duplicated tender documents attached to an opportunity, merging
 * `opportunities.documents` with any extras in `raw_json.documents` (deduped by URL,
 * keeping only files we could open, not links to a site's sign-in page). Single source of truth so the Documents
 * panel and the summary-header count never disagree.
 */
export function collectTenderDocuments(opp: DocSource): NormalizedDocument[] {
  const base = (opp.documents ?? []) as NormalizedDocument[];
  const seen = new Set(base.map((d) => d.url).filter(Boolean));

  const extra: NormalizedDocument[] = [];
  const raw = opp.raw_json as Record<string, unknown> | null;
  if (raw && Array.isArray(raw.documents)) {
    for (const d of raw.documents as Array<Record<string, unknown>>) {
      if (typeof d.url === "string" && !seen.has(d.url)) {
        seen.add(d.url);
        extra.push({
          title: typeof d.title === "string" ? d.title : "Untitled document",
          url: d.url,
          format: typeof d.format === "string" ? d.format : undefined,
          documentType:
            typeof d.documentType === "string" ? d.documentType : undefined,
        });
      }
    }
  }

  return [...base, ...extra].filter((d) => d.url && !isSitePage(d.url));
}

/** A readable name. Feeds often title a document with its type code, "tenderNotice". */
export function documentLabel(title: string): string {
  if (!/^[a-z]+([A-Z][a-z]+)+$/.test(title)) return title;
  const words = title.replace(/([A-Z])/g, " $1").toLowerCase();
  return words[0].toUpperCase() + words.slice(1);
}

/** Files the notice names without a link, so the firm knows what to look for. */
export function namedFiles(docs: NormalizedDocument[] | null): string[] {
  return [
    ...new Set(
      (docs ?? []).filter((d) => !d.url && d.title).map((d) => d.title),
    ),
  ];
}
