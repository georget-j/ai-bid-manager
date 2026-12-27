// Central tender-document store (migration 040).
//
// Single source of truth for fetching + caching buyer-published tender documents.
// Documents are stored ONCE, globally, keyed by content hash, with their extracted
// text persisted for reuse by extraction and re-evaluation. The same tender PDF is
// never downloaded or re-extracted twice — across orgs — because opportunities (and
// therefore their attached documents) are a global catalog (migration 023).

import { refusalText } from "@/lib/ai-stopped";
import { createHash, randomUUID } from "crypto";
import { extractText } from "@/lib/extractors";
import { isFirstSheetOnly } from "@/lib/extractors/xlsx";
import { getServiceSupabase } from "@/lib/supabase-service";
import { safeFetch } from "@/lib/safe-fetch";
import { collectTenderDocuments } from "@/lib/procurement/documents";
import type {
  NormalizedDocument,
  NormalizedLot,
} from "@/lib/procurement/types";

const MAX_DOC_SIZE = 10 * 1024 * 1024;
const BUCKET = "tender-docs";

const BROWSER_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  Accept:
    "application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/octet-stream,*/*;q=0.8",
  "Accept-Language": "en-GB,en;q=0.9",
  "Cache-Control": "no-cache",
};

export type TenderDocErrorKind =
  | "access-denied"
  | "rate-limited"
  | "timeout"
  | "too-large"
  | "fetch-failed"
  | "server-error"
  | "no-text";

/** Typed error so callers can map to the right HTTP response or skip a doc. */
export class TenderDocError extends Error {
  kind: TenderDocErrorKind;
  status?: number;
  retryAfter?: string | null;

  constructor(
    kind: TenderDocErrorKind,
    message: string,
    opts?: { status?: number; retryAfter?: string | null },
  ) {
    super(message);
    this.name = "TenderDocError";
    this.kind = kind;
    this.status = opts?.status;
    this.retryAfter = opts?.retryAfter ?? null;
  }
}

export interface TenderDocResult {
  tenderDocumentId: string;
  extractedText: string;
  fileName: string;
  fromCache: boolean;
}

function sha256(input: string | Buffer): string {
  return createHash("sha256").update(input).digest("hex");
}

function guessFileName(source: string, contentType: string | null): string {
  try {
    const urlPath = new URL(source).pathname;
    const urlFile = decodeURIComponent(urlPath.split("/").pop() ?? "");
    if (urlFile.includes(".")) return urlFile;
  } catch {
    // not a URL (e.g. a storage path) — fall through
    const tail = source.split("/").pop() ?? "";
    if (tail.includes(".")) return tail;
  }
  const ext = contentType?.includes("pdf")
    ? ".pdf"
    : contentType?.includes("word") || contentType?.includes("docx")
      ? ".docx"
      : contentType?.includes("excel") || contentType?.includes("spreadsheet")
        ? ".xlsx"
        : ".txt";
  return `document${ext}`;
}

/** Why a file couldn't be read, and what the firm can do about it. */
export function unreadable(fileName: string, err?: unknown): string {
  // Photos are read by the AI.
  const refused = refusalText(err);
  if (refused) return refused;
  if (
    /password/i.test(err instanceof Error ? err.message : String(err ?? ""))
  ) {
    return "It's locked with a password. Open it with the password, save a copy without one, and add that.";
  }
  if (err !== undefined) {
    return "It looks damaged. Download it again from where you got it, or save it as a Word file or PDF and add that.";
  }
  return /\.pdf$/i.test(fileName)
    ? "It has no words we can read, so it may be a scan or photos. Ask the buyer for the Word version, or type the questions into a Word file and add that."
    : "There are no words in it that we can read. Check it's the right file.";
}

/** Download bytes from a procurement URL, throwing a typed TenderDocError. */
async function fetchBytes(
  url: string,
): Promise<{ buffer: Buffer; fileName: string; contentType: string }> {
  let res: Response;
  try {
    // SSRF guard: URLs come from external procurement feeds — safeFetch rejects
    // private/loopback/metadata hosts and follows redirects manually (max 5
    // hops), re-validating every hop. Blocked URLs surface as "fetch-failed".
    res = await safeFetch(url, {
      headers: BROWSER_HEADERS,
      signal: AbortSignal.timeout(30_000),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Request failed";
    if (msg.toLowerCase().includes("abort")) {
      throw new TenderDocError(
        "timeout",
        "Document download timed out — download it manually and upload it here",
      );
    }
    throw new TenderDocError(
      "fetch-failed",
      "Failed to fetch document from URL",
    );
  }

  if (!res.ok) {
    if (res.status === 403 || res.status === 401) {
      throw new TenderDocError("access-denied", "access-denied", {
        status: res.status,
      });
    }
    if (res.status === 429) {
      const bodyText = await res.text().catch(() => "");
      throw new TenderDocError(
        "rate-limited",
        bodyText || "Rate limit exceeded on the document server.",
        { status: 429, retryAfter: res.headers.get("retry-after") },
      );
    }
    throw new TenderDocError(
      "server-error",
      `Document server returned ${res.status}`,
      { status: res.status },
    );
  }

  const contentType = res.headers.get("content-type") ?? "";
  const fileName = guessFileName(url, contentType);
  const buffer = Buffer.from(await res.arrayBuffer());

  if (buffer.length > MAX_DOC_SIZE) {
    throw new TenderDocError("too-large", "Document too large (max 10 MB)");
  }

  return { buffer, fileName, contentType };
}

type ServiceSupabase = ReturnType<typeof getServiceSupabase>;

/** Link a tender document to an opportunity (idempotent). */
async function ensureLink(
  supabase: ServiceSupabase,
  opportunityId: string,
  tenderDocumentId: string,
  title: string | null,
  sourceUrl: string,
): Promise<void> {
  await supabase.from("opportunity_tender_documents").upsert(
    {
      opportunity_id: opportunityId,
      tender_document_id: tenderDocumentId,
      title,
      source_url: sourceUrl,
    },
    { onConflict: "opportunity_id,tender_document_id" },
  );
}

/** Link an uploaded file to the firm that uploaded it (idempotent). */
async function ensureUploadLink(
  supabase: ServiceSupabase,
  orgId: string,
  opportunityId: string,
  tenderDocumentId: string,
  title: string | null,
): Promise<void> {
  const { error } = await supabase.from("org_tender_documents").upsert(
    {
      org_id: orgId,
      opportunity_id: opportunityId,
      tender_document_id: tenderDocumentId,
      title,
    },
    { onConflict: "org_id,opportunity_id,tender_document_id" },
  );
  if (error) {
    throw new TenderDocError(
      "server-error",
      `Failed to save the uploaded file: ${error.message}`,
    );
  }
}

/**
 * Fetch a tender document, reusing the central store when possible.
 *
 * 1. URL fast path — if we have this URL's text already, return it (no download).
 * 2. Content dedup — after download, identical bytes (even from a different URL)
 *    reuse the existing row and stored object (no re-upload, no re-extraction).
 * 3. Otherwise download → store bytes globally → extract text once → persist.
 *
 * Always (idempotently) links the document to the opportunity.
 * Throws TenderDocError on fetch/extraction failure.
 */
export async function getOrFetchTenderDoc(
  url: string,
  opportunityId: string,
  title?: string | null,
): Promise<TenderDocResult> {
  const supabase = getServiceSupabase();
  const urlHash = sha256(url);

  // 1. URL fast path — no network fetch.
  const { data: byUrl } = await supabase
    .from("tender_documents")
    .select("id, extracted_text, storage_path, content_type")
    .eq("url_hash", urlHash)
    .limit(1)
    .maybeSingle();

  if (
    byUrl?.extracted_text &&
    !isFirstSheetOnly(byUrl.storage_path, byUrl.extracted_text)
  ) {
    await ensureLink(supabase, opportunityId, byUrl.id, title ?? null, url);
    return {
      tenderDocumentId: byUrl.id,
      extractedText: byUrl.extracted_text,
      fileName: guessFileName(byUrl.storage_path, byUrl.content_type),
      fromCache: true,
    };
  }

  // 2. Download + content dedup.
  const { buffer, fileName, contentType } = await fetchBytes(url);
  const contentHash = sha256(buffer);

  const { data: byContent } = await supabase
    .from("tender_documents")
    .select("id, extracted_text")
    .eq("content_hash", contentHash)
    .limit(1)
    .maybeSingle();

  if (
    byContent?.extracted_text &&
    !isFirstSheetOnly(fileName, byContent.extracted_text)
  ) {
    await ensureLink(supabase, opportunityId, byContent.id, title ?? null, url);
    return {
      tenderDocumentId: byContent.id,
      extractedText: byContent.extracted_text,
      fileName,
      fromCache: true,
    };
  }

  // 3. New document — extract text once and persist.
  let extractedText: string;
  let pageCount: number | null = null;
  let wordCount: number | null = null;
  try {
    const extraction = await extractText(buffer, fileName);
    extractedText = extraction.text;
    pageCount = extraction.pageCount ?? null;
    wordCount = extraction.wordCount ?? null;
  } catch (err) {
    throw new TenderDocError("no-text", unreadable(fileName, err));
  }

  if (!extractedText.trim()) {
    throw new TenderDocError("no-text", unreadable(fileName));
  }

  const storagePath = `central/${contentHash}/${fileName}`;
  await supabase.storage.from(BUCKET).upload(storagePath, buffer, {
    contentType: contentType || "application/octet-stream",
    upsert: true,
  });

  const { data: inserted, error } = await supabase
    .from("tender_documents")
    .upsert(
      {
        url,
        url_hash: urlHash,
        content_hash: contentHash,
        storage_path: storagePath,
        content_type: contentType || null,
        byte_size: buffer.length,
        extracted_text: extractedText,
        page_count: pageCount,
        word_count: wordCount,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "content_hash" },
    )
    .select("id")
    .single();

  if (error || !inserted) {
    throw new TenderDocError(
      "server-error",
      `Failed to store tender document: ${error?.message ?? "unknown"}`,
    );
  }

  await ensureLink(supabase, opportunityId, inserted.id, title ?? null, url);

  return {
    tenderDocumentId: inserted.id,
    extractedText,
    fileName,
    fromCache: false,
  };
}

/**
 * Store a manually-uploaded tender document (bytes, no source URL) in the central
 * store and link it to the opportunity for this firm only, because an upload may
 * not be public buyer material. Deduped by content hash. Used as the
 * fallback for portal-locked documents the user downloads and uploads by hand.
 */
export async function uploadTenderDoc(
  buffer: Buffer,
  fileName: string,
  contentType: string,
  orgId: string,
  opportunityId: string,
  title?: string | null,
): Promise<TenderDocResult> {
  const supabase = getServiceSupabase();
  const contentHash = sha256(buffer);
  const syntheticUrl = `upload://${contentHash}/${fileName}`;
  const urlHash = sha256(syntheticUrl);

  // Content dedup — identical bytes reuse the existing row.
  const { data: byContent } = await supabase
    .from("tender_documents")
    .select("id, extracted_text")
    .eq("content_hash", contentHash)
    .limit(1)
    .maybeSingle();

  if (
    byContent?.extracted_text &&
    !isFirstSheetOnly(fileName, byContent.extracted_text)
  ) {
    await ensureUploadLink(
      supabase,
      orgId,
      opportunityId,
      byContent.id,
      title ?? null,
    );
    return {
      tenderDocumentId: byContent.id,
      extractedText: byContent.extracted_text,
      fileName,
      fromCache: true,
    };
  }

  let extractedText: string;
  let pageCount: number | null = null;
  let wordCount: number | null = null;
  try {
    const extraction = await extractText(buffer, fileName);
    extractedText = extraction.text;
    pageCount = extraction.pageCount ?? null;
    wordCount = extraction.wordCount ?? null;
  } catch (err) {
    throw new TenderDocError("no-text", unreadable(fileName, err));
  }
  if (!extractedText.trim()) {
    throw new TenderDocError("no-text", unreadable(fileName));
  }

  const storagePath = `central/${contentHash}/${fileName}`;
  await supabase.storage.from(BUCKET).upload(storagePath, buffer, {
    contentType: contentType || "application/octet-stream",
    upsert: true,
  });

  const { data: inserted, error } = await supabase
    .from("tender_documents")
    .upsert(
      {
        url: syntheticUrl,
        url_hash: urlHash,
        content_hash: contentHash,
        storage_path: storagePath,
        content_type: contentType || null,
        byte_size: buffer.length,
        extracted_text: extractedText,
        page_count: pageCount,
        word_count: wordCount,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "content_hash" },
    )
    .select("id")
    .single();

  if (error || !inserted) {
    throw new TenderDocError(
      "server-error",
      `Failed to store tender document: ${error?.message ?? "unknown"}`,
    );
  }

  await ensureUploadLink(
    supabase,
    orgId,
    opportunityId,
    inserted.id,
    title ?? null,
  );
  return {
    tenderDocumentId: inserted.id,
    extractedText,
    fileName,
    fromCache: false,
  };
}

/** Where one firm's big files wait until they are read. */
function incomingFolder(orgId: string, opportunityId: string): string {
  return `incoming/${orgId}/${opportunityId}/`;
}

/** A one-use link for the page to send a file straight to storage. */
export async function createUploadLink(
  orgId: string,
  opportunityId: string,
): Promise<{ path: string; token: string } | null> {
  const { data, error } = await getServiceSupabase()
    .storage.from(BUCKET)
    .createSignedUploadUrl(
      `${incomingFolder(orgId, opportunityId)}${randomUUID()}`,
    );
  if (error) {
    console.error("[tender-docs] no upload link:", error.message);
    return null;
  }
  return { path: data.path, token: data.token };
}

/** Takes a file out of the firm's own folder, and never from anyone else's. */
export async function takeUploadedFile(
  orgId: string,
  opportunityId: string,
  path: string,
): Promise<Blob | null> {
  const folder = incomingFolder(orgId, opportunityId);
  if (!path.startsWith(folder) || !/^[\w-]+$/.test(path.slice(folder.length))) {
    return null;
  }
  const bucket = getServiceSupabase().storage.from(BUCKET);
  const { data } = await bucket.download(path);
  // It is stored again under its contents, so this copy isn't needed.
  await bucket.remove([path]);
  return data;
}

/** Collect distinct document URLs attached to an opportunity (documents + raw_json). */
export function collectOpportunityDocUrls(opp: {
  documents?: NormalizedDocument[] | null;
  raw_json?: unknown;
}): NormalizedDocument[] {
  // Delegates to the shared, dependency-free helper so every surface (this module,
  // the fetch-documents route, and the summary-header count) uses one implementation.
  return collectTenderDocuments(opp);
}

export interface LinkedTenderText {
  tenderDocumentId: string;
  title: string;
  extractedText: string;
}

type LinkRow = { title: string | null; tender_documents: unknown };

/**
 * Text of the tender's files as this firm sees them: the buyer's own, plus the
 * ones the firm uploaded.
 */
export async function getOpportunityTenderTexts(
  opportunityId: string,
  orgId: string,
): Promise<LinkedTenderText[]> {
  const supabase = getServiceSupabase();
  const [published, uploaded] = await Promise.all([
    supabase
      .from("opportunity_tender_documents")
      .select("title, source_url, tender_documents ( id, extracted_text )")
      .eq("opportunity_id", opportunityId),
    supabase
      .from("org_tender_documents")
      .select("title, tender_documents ( id, extracted_text )")
      .eq("opportunity_id", opportunityId)
      .eq("org_id", orgId),
  ]);

  // Uploads made before org_tender_documents existed sit among the published links.
  const rows: LinkRow[] = [
    ...(published.data ?? []).filter(
      (r) => !r.source_url?.startsWith("upload://"),
    ),
    ...(uploaded.data ?? []),
  ];

  const out = new Map<string, LinkedTenderText>();
  for (const row of rows) {
    const td = row.tender_documents as
      | { id: string; extracted_text: string | null }
      | { id: string; extracted_text: string | null }[]
      | null;
    const doc = Array.isArray(td) ? td[0] : td;
    if (doc?.extracted_text?.trim() && !out.has(doc.id)) {
      out.set(doc.id, {
        tenderDocumentId: doc.id,
        title: row.title ?? "Tender document",
        extractedText: doc.extracted_text,
      });
    }
  }
  return [...out.values()];
}

/** The notice itself, as text: title, buyer, description and lots. */
export function noticeText(opp: {
  title?: string | null;
  buyer_name?: string | null;
  description?: string | null;
  lots?: NormalizedLot[] | null;
  cpv_codes?: string[] | null;
}): string {
  const lotText = (opp.lots ?? [])
    .map((l, i) => `Lot ${i + 1}: ${l.title ?? ""}\n${l.description ?? ""}`)
    .join("\n\n");

  return [
    opp.title ? `Title: ${opp.title}` : null,
    opp.buyer_name ? `Buyer: ${opp.buyer_name}` : null,
    opp.description ? `\nDescription:\n${opp.description}` : null,
    lotText ? `\nLot details:\n${lotText}` : null,
    opp.cpv_codes?.length ? `\nCPV codes: ${opp.cpv_codes.join(", ")}` : null,
  ]
    .filter(Boolean)
    .join("\n");
}

/** Map a TenderDocError to the JSON response shape used by the document routes. */
export function tenderDocErrorResponse(err: TenderDocError): {
  body: Record<string, unknown>;
  status: number;
} {
  switch (err.kind) {
    case "access-denied":
      return { body: { error: "access-denied" }, status: 403 };
    case "rate-limited":
      return {
        body: {
          error: "rate-limited",
          message: err.message,
          retryAfter: err.retryAfter,
        },
        status: 429,
      };
    case "too-large":
      return { body: { error: err.message }, status: 400 };
    case "no-text":
      return { body: { error: err.message }, status: 400 };
    case "timeout":
      return { body: { error: err.message }, status: 502 };
    default:
      return { body: { error: err.message }, status: 502 };
  }
}
