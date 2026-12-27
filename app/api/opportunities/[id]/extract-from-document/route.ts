export const maxDuration = 60;

import { aiErrorResponse } from "@/lib/ai-stopped";
import { NextRequest, NextResponse } from "next/server";
import { getRequestOrgId } from "@/lib/org";
import { extractRFPQuestions } from "@/lib/rfp-extract";
import { saveQuestions, toQuestionFields } from "@/lib/opportunity-questions";
import { getServiceSupabase } from "@/lib/supabase";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  getOrFetchTenderDoc,
  TenderDocError,
  tenderDocErrorResponse,
} from "@/lib/tender-docs";

interface Params {
  params: Promise<{ id: string }>;
}

export async function POST(request: NextRequest, { params }: Params) {
  const limited = await checkRateLimit(request, "upload");
  if (limited) return limited;

  const orgId = await getRequestOrgId();
  if (!orgId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: opportunityId } = await params;

  let body: { url?: string };
  try {
    body = (await request.json()) as { url?: string };
  } catch {
    return NextResponse.json(
      { error: "Invalid request body" },
      { status: 400 },
    );
  }

  const url = body.url;
  if (!url || typeof url !== "string") {
    return NextResponse.json({ error: "url required" }, { status: 400 });
  }

  // ── Fetch + cache via the central tender document store ─────────────────────
  // Deduped + globally shared: the same tender is never downloaded or re-extracted
  // twice, and its text is persisted for reuse by extraction and re-evaluation.
  let text: string;
  let fromCache: boolean;
  let documentId: string;
  let title: string;
  try {
    const doc = await getOrFetchTenderDoc(url, opportunityId);
    text = doc.extractedText;
    fromCache = doc.fromCache;
    documentId = doc.tenderDocumentId;
    title = doc.fileName;
  } catch (err) {
    if (err instanceof TenderDocError) {
      const { body: errBody, status } = tenderDocErrorResponse(err);
      return NextResponse.json(errBody, { status });
    }
    throw err;
  }

  let rfpQuestions;
  try {
    rfpQuestions = await extractRFPQuestions(text);
  } catch (err) {
    console.error("[extract-from-document]", err);
    return aiErrorResponse(
      err,
      "We couldn't read this file just now. Please try again in a few minutes.",
    );
  }
  if (rfpQuestions.length === 0) {
    return NextResponse.json(
      { error: "No questions found in document" },
      { status: 400 },
    );
  }

  // ── Persist questions ─────────────────────────────────────────────────────
  // Only one document was read, so questions from the others stay.
  try {
    const { added } = await saveQuestions(
      getServiceSupabase(),
      opportunityId,
      orgId,
      rfpQuestions.map((q, i) =>
        toQuestionFields(q, { label: title, documentId }, i),
      ),
      { keepAll: true },
    );
    return NextResponse.json({ questions_saved: added, cached: fromCache });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save" },
      { status: 500 },
    );
  }
}
