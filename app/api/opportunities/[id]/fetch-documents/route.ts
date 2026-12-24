export const maxDuration = 60;

import { NextRequest, NextResponse } from "next/server";
import { getRequestOrgId } from "@/lib/org";
import { getOpportunity } from "@/lib/procurement/data";
import { collectTenderDocuments } from "@/lib/procurement/documents";
import type { NormalizedDocument } from "@/lib/procurement/types";
import { getOrFetchTenderDoc } from "@/lib/tender-docs";

interface Params {
  params: Promise<{ id: string }>;
}

export interface EnrichedDocument extends NormalizedDocument {
  accessibility: "accessible" | "portal-required" | "unknown" | "error";
  errorMessage?: string;
}

async function checkAccessibility(url: string): Promise<{
  accessibility: "accessible" | "portal-required" | "unknown" | "error";
  errorMessage?: string;
}> {
  const BROWSER_HEADERS = {
    "User-Agent":
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    Accept: "*/*",
    "Accept-Language": "en-GB,en;q=0.9",
  };

  try {
    const res = await fetch(url, {
      method: "HEAD",
      headers: BROWSER_HEADERS,
      signal: AbortSignal.timeout(5_000),
      redirect: "follow",
    });
    if (res.ok) {
      return { accessibility: "accessible" };
    }
    if (res.status === 401 || res.status === 403) {
      return { accessibility: "portal-required" };
    }
    return { accessibility: "error", errorMessage: `HTTP ${res.status}` };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Request failed";
    return {
      accessibility: "unknown",
      errorMessage: msg.toLowerCase().includes("abort") ? "Timeout" : msg,
    };
  }
}

export async function POST(_request: NextRequest, { params }: Params) {
  const orgId = await getRequestOrgId();
  if (!orgId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const opp = await getOpportunity(id);
  if (!opp) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const allDocs = collectTenderDocuments(opp);

  const CONCURRENCY = 8;
  const results: EnrichedDocument[] = [];

  for (let i = 0; i < allDocs.length; i += CONCURRENCY) {
    const batch = allDocs.slice(i, i + CONCURRENCY);
    const checked = await Promise.allSettled(
      batch.map((doc) =>
        checkAccessibility(doc.url!).then((check) => ({
          ...doc,
          ...check,
        })),
      ),
    );
    for (let j = 0; j < batch.length; j++) {
      const r = checked[j];
      results.push(
        r.status === "fulfilled"
          ? r.value
          : {
              ...batch[j],
              accessibility: "error",
              errorMessage: "Check failed",
            },
      );
    }
  }

  // Warm the central store for accessible docs: download once, extract text once,
  // and link to this opportunity so "Get all details" reads text with no re-fetch.
  // Non-fatal — accessibility was already determined above.
  await Promise.allSettled(
    results
      .filter((d) => d.accessibility === "accessible" && d.url)
      .map((d) =>
        getOrFetchTenderDoc(d.url!, id, d.title ?? null).catch(() => null),
      ),
  );

  return NextResponse.json({ documents: results });
}
