export const maxDuration = 60;

import { aiErrorResponse, isAiStopped } from "@/lib/ai-stopped";
import { NextRequest, NextResponse } from "next/server";
import { getRequestOrgId } from "@/lib/org";
import { getOpportunity, markBidStarted } from "@/lib/procurement/data";
import { getServiceSupabase } from "@/lib/supabase";
import { extractTender, MAX_DOCUMENT_CHARS } from "@/lib/rfp-extract";
import { toTenderDate } from "@/lib/bid-dates";
import { saveTenderDates } from "@/lib/bid-dates-store";
import { limitPassages } from "@/lib/answer-limits";
import { tidyQuestions } from "@/lib/merge-requirements";
import { settleMustHaves } from "@/lib/must-haves-store";
import {
  dropRepeatedInstructions,
  questionKey,
  saveQuestions,
  toQuestionFields,
  type QuestionFields,
} from "@/lib/opportunity-questions";
import {
  collectOpportunityDocUrls,
  getOpportunityTenderTexts,
  getOrFetchTenderDoc,
  noticeText,
} from "@/lib/tender-docs";

interface Params {
  params: Promise<{ id: string }>;
}

const MAX_DOCS = 12;
const EXTRACT_CONCURRENCY = 4;
const MAX_RULES_CHARS = 12_000;
/** Everything but saving has to be done by now, to finish inside maxDuration. */
const READ_BY_MS = 52_000;

const DESCRIPTION_LABEL = "Opportunity description";

interface ExtractionSource {
  label: string;
  documentId: string | null;
  text: string;
}

/** Run an async mapper over items with bounded concurrency. */
async function runPool<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, worker),
  );
  return results;
}

export async function POST(_request: NextRequest, { params }: Params) {
  const orgId = await getRequestOrgId();
  if (!orgId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const startedAt = Date.now();
  const { id: opportunityId } = await params;
  const opp = await getOpportunity(opportunityId);
  if (!opp) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  // 1. Warm + link accessible tender documents (cached → fast, deduped).
  //    Portal-locked / unreachable docs are skipped, and named in `warnings`.
  const docUrls = collectOpportunityDocUrls(opp).slice(0, MAX_DOCS);
  const fetched = await Promise.allSettled(
    docUrls.map((d) =>
      getOrFetchTenderDoc(d.url!, opportunityId, d.title ?? null),
    ),
  );
  const warnings = docUrls.flatMap((d, i) =>
    fetched[i].status === "rejected"
      ? [
          `We couldn't open "${d.title ?? "a tender document"}". Download it from the buyer's site and upload it here.`,
        ]
      : [],
  );

  // 2. Assemble sources: opportunity description + every linked document's text.
  const sources: ExtractionSource[] = [];
  const descriptionText = noticeText(opp);
  if (descriptionText.trim()) {
    sources.push({
      label: DESCRIPTION_LABEL,
      documentId: null,
      text: descriptionText,
    });
  }

  const linked = await getOpportunityTenderTexts(opportunityId, orgId);
  for (const doc of linked) {
    sources.push({
      label: doc.title,
      documentId: doc.tenderDocumentId,
      text: doc.extractedText,
    });
  }

  if (sources.length === 0) {
    return NextResponse.json(
      { error: "No description or accessible tender documents to extract" },
      { status: 400 },
    );
  }

  // 3. Extract per source (bounded concurrency), stamping provenance.
  const perSource = await runPool(sources, EXTRACT_CONCURRENCY, async (src) => {
    try {
      // The scoring table is often in one file and the questions in another.
      const rules = sources
        .filter((other) => other !== src)
        .map((other) => limitPassages(other.text))
        .filter(Boolean)
        .join("\n…\n")
        .slice(0, MAX_RULES_CHARS);
      const { questions, dates } = await extractTender(src.text, {
        rules,
        deadline: opp.deadline_at,
      });
      return { src, questions, dates, err: null };
    } catch (err) {
      console.error(`Question extraction failed for "${src.label}":`, err);
      return { src, questions: null, dates: [], err };
    }
  });

  const unread = perSource.filter((r) => r.questions === null);
  if (unread.length === perSource.length) {
    return aiErrorResponse(
      (unread.find((r) => isAiStopped(r.err)) ?? unread[0]).err,
      "We couldn't read the tender just now. Nothing you've written has changed. Please try again in a few minutes.",
      502,
    );
  }
  for (const { src } of unread) {
    warnings.push(`We couldn't read "${src.label}" this time. Try again.`);
  }
  for (const src of sources) {
    if (src.text.length > MAX_DOCUMENT_CHARS) {
      warnings.push(
        `"${src.label}" is very long, so we only read the first part. Check the rest for questions.`,
      );
    }
  }

  // 4. Merge + dedup by normalized question text (first source wins provenance).
  const seen = new Set<string>();
  const found: QuestionFields[] = [];
  for (const { src, questions } of perSource) {
    for (const q of questions ?? []) {
      const key = questionKey(q.text);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      found.push(toQuestionFields(q, src, found.length));
    }
  }
  const all = dropRepeatedInstructions(found);
  const tidied = await tidyQuestions(
    all,
    READ_BY_MS - (Date.now() - startedAt),
  );
  const extracted = tidied ?? all;

  // Dates are worth keeping even when the notice asks no questions yet.
  const dates = perSource.flatMap(({ src, dates: read }) =>
    read.flatMap((d) => toTenderDate(d, src.label) ?? []),
  );
  try {
    await saveTenderDates(
      orgId,
      opportunityId,
      dates,
      unread.length === 0 && warnings.length === 0,
    );
  } catch (err) {
    console.error("[dates] could not save:", err);
    warnings.push(
      "We couldn't save the dates from this tender. Check it for a site visit and a last day for questions.",
    );
  }

  // A date to keep is a reason to have it on My bids.
  if (dates.length > 0) await markBidStarted(opportunityId, orgId);

  if (extracted.length === 0) {
    return NextResponse.json(
      {
        error: [
          opp.added_by_org_id
            ? "We couldn't find any questions in what you've added."
            : "This notice doesn't ask any questions yet.",
          ...(warnings.length > 0
            ? warnings
            : [
                opp.added_by_org_id
                  ? "If you were sent a form or a list of questions, upload it here. If you only need to describe how you'd do the job, use the usual roofing headings."
                  : "The buyer may not have published the tender documents. If you have them, upload them here. Otherwise, check back later.",
              ]),
        ].join(" "),
      },
      { status: 400 },
    );
  }

  // 5. Save, keeping every answer the firm already has.
  try {
    const { counts } = await saveQuestions(
      getServiceSupabase(),
      opportunityId,
      orgId,
      extracted,
      { unreadSources: new Set(unread.map((r) => r.src.label)) },
    );
    await markBidStarted(opportunityId, orgId);
    // The page does this too, so a failure here only delays it.
    await settleMustHaves(orgId, opportunityId).catch((err) =>
      console.error("[must-haves]", err),
    );
    return NextResponse.json({
      counts,
      sources: sources.map((s) => s.label),
      warnings,
      // Reading a long tender leaves no time, so the page asks for it next.
      untidy: tidied === null,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save" },
      { status: 500 },
    );
  }
}
