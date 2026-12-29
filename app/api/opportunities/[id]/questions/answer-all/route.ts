import { AI_STOPPED, refusalText } from "@/lib/ai-stopped";
import { NextRequest } from "next/server";
import { getRequestOrgId } from "@/lib/org";
import { confirmedFacts, settleMustHaves } from "@/lib/must-haves-store";
import { getServiceSupabase } from "@/lib/supabase-service";
import { retrieveChunks } from "@/lib/retrieval";
import { generateRFPResponse } from "@/lib/generation";
import { verifyCitations } from "@/lib/citations";
import { limitText, withLimits } from "@/lib/answer-limits";
import { tenderContextFor } from "@/lib/tender-context";
import { getOpportunityTenderTexts, noticeText } from "@/lib/tender-docs";
import { getOpportunity, getOrgProfile } from "@/lib/procurement/data";
import { getSupplierPack } from "@/lib/supplier-pack/data";
import { firmChunk } from "@/lib/supplier-pack/facts";
import { safetySchemeNote } from "@/lib/safety-schemes";
import { answerFields } from "@/lib/opportunity-answers";
import { pastAnswerSources } from "@/lib/past-answers";
import {
  answerGuide,
  isRoofingTender,
  presetSectionFor,
} from "@/lib/response-preset";

interface Params {
  params: Promise<{ id: string }>;
}

// Generation runs OpenAI retrieval + completion per question (concurrency 3). The
// default serverless timeout was silently truncating the SSE batch mid-flight, so
// later questions were never written. Raise to the platform max.
export const maxDuration = 60;

// Start no new batch after this, so the last one finishes inside maxDuration.
// The page asks again for whatever is left (see draftAnswers).
const STOP_STARTING_AFTER_MS = 35_000;

const DRAFT_FAILED =
  "We couldn't write this one just now. Press Try again, or write it yourself.";

const DRAFT_STOPPED =
  "Our AI help wasn't working, so this one hasn't been written. Press Try again later, or write it yourself.";

/** Why a draft wasn't written, for its card. */
function whyNot(err: unknown): string {
  const refused = refusalText(err);
  if (!refused) return DRAFT_FAILED;
  return refused === AI_STOPPED
    ? DRAFT_STOPPED
    : `This one hasn't been written. ${refused}`;
}

const encoder = new TextEncoder();

function sseEvent(event: string, data: unknown): Uint8Array {
  return encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

export async function POST(request: NextRequest, { params }: Params) {
  const orgId = await getRequestOrgId();
  if (!orgId) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
    });
  }

  const startedAt = Date.now();
  const { id } = await params;

  // Optional filter: only answer specific question IDs (used by per-row Answer button)
  let questionIds: string[] | null = null;
  try {
    const body = (await request.json()) as { questionIds?: string[] };
    if (Array.isArray(body.questionIds) && body.questionIds.length > 0) {
      questionIds = body.questionIds;
    }
  } catch {
    // no body — answer all unanswered
  }

  const supabase = getServiceSupabase();

  // Look up the client associated with this opportunity (via pipeline row)
  const { data: pipelineRow } = await supabase
    .from("bid_pipeline")
    .select("client_id, shown_jobs")
    .eq("opportunity_id", id)
    .eq("org_id", orgId)
    .maybeSingle();
  const clientId: string | null = pipelineRow?.client_id ?? null;

  let query = supabase
    .from("opportunity_questions")
    .select(
      "id, question_text, question_class, word_limit, page_limit, char_limit, updated_at",
    )
    .eq("opportunity_id", id)
    .eq("org_id", orgId);

  if (questionIds) {
    query = query.in("id", questionIds);
  } else {
    query = query.eq("answer_status", "unanswered");
  }

  const { data: questions, error } = await query;

  if (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
    });
  }

  if (!questions || questions.length === 0) {
    return new Response(
      encoder.encode(
        `event: done\ndata: ${JSON.stringify({ total: 0, answered: 0 })}\n\n`,
      ),
      {
        headers: {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache",
          Connection: "keep-alive",
        },
      },
    );
  }

  // The firm's own details are a source for every answer. When the bid is for a
  // client, the profile describes someone else, so leave it out.
  const profile = clientId
    ? null
    : firmChunk(
        await getOrgProfile(orgId),
        await getSupplierPack(orgId),
        pipelineRow?.shown_jobs ?? [],
      );
  const confirmed = clientId
    ? ""
    : confirmedFacts(
        await settleMustHaves(orgId, id)
          .then((r) => r.items)
          .catch(() => null),
      );
  if (profile && confirmed) profile.content += `\n${confirmed}`;
  const pastAnswers = clientId
    ? () => []
    : await pastAnswerSources(
        orgId,
        id,
        questions
          .filter((q) => q.question_class === "question")
          .map((q) => q.question_text),
      );

  const opp = await getOpportunity(id);
  const roofingTender = opp && isRoofingTender(opp) ? opp : null;

  const documents = await getOpportunityTenderTexts(id, orgId);
  const aboutTheJob = await tenderContextFor(
    [
      ...(opp ? [{ title: "The notice", text: noticeText(opp) }] : []),
      ...documents.map((d) => ({ title: d.title, text: d.extractedText })),
    ],
    questions.map((q) => q.question_text),
  );

  const total = questions.length;
  let answered = 0;

  const stream = new ReadableStream({
    async start(controller) {
      controller.enqueue(sseEvent("start", { total }));

      const CONCURRENCY = 3;
      for (let i = 0; i < questions.length; i += CONCURRENCY) {
        if (Date.now() - startedAt > STOP_STARTING_AFTER_MS) break;
        const batch = questions.slice(i, i + CONCURRENCY);

        await Promise.allSettled(
          batch.map(async (q) => {
            try {
              const found = await retrieveChunks(
                q.question_text,
                orgId,
                clientId,
              );
              const chunks = [
                ...(profile ? [profile] : []),
                ...pastAnswers(q.question_text),
                ...found,
              ];
              const section =
                roofingTender && q.question_class === "question"
                  ? presetSectionFor(q.question_text)
                  : null;
              const guide = [
                section &&
                  roofingTender &&
                  answerGuide(
                    section,
                    // The description is in "About the job" already.
                    { ...roofingTender, description: null },
                    limitText(q) !== null,
                  ),
                safetySchemeNote(
                  q.question_text,
                  chunks.map((c) => c.content),
                ),
              ]
                .filter(Boolean)
                .join("\n\n");
              const rawResponse = await generateRFPResponse(
                withLimits(q.question_text, q),
                chunks,
                undefined,
                {
                  aboutTheJob: aboutTheJob(q.question_text),
                  answerGuide: guide || undefined,
                },
              );
              const retrievedIds = new Set(chunks.map((c) => c.id));
              const { response } = verifyCitations(rawResponse, retrievedIds);

              const fields = answerFields(response, chunks);

              // Someone may have changed the answer while this was written.
              // Theirs stays.
              await supabase
                .from("opportunity_questions")
                .update({
                  ...fields,
                  updated_at: new Date().toISOString(),
                })
                .eq("id", q.id)
                .eq("updated_at", q.updated_at);

              answered++;
              controller.enqueue(
                sseEvent("progress", {
                  questionId: q.id,
                  status: fields.answer_status,
                  preview: response.draft_answer?.slice(0, 120) ?? "",
                  answered,
                  total,
                }),
              );
            } catch (err) {
              // Say so on the card, or it would need the firm without saying why.
              console.error("[draft]", err);
              await supabase
                .from("opportunity_questions")
                .update({
                  answer_status: "needs-review",
                  confidence_level: "low",
                  confidence_score: 0,
                  confidence_reason: whyNot(err),
                  updated_at: new Date().toISOString(),
                })
                .eq("id", q.id)
                .eq("updated_at", q.updated_at);

              answered++;
              controller.enqueue(
                sseEvent("progress", {
                  questionId: q.id,
                  status: "needs-review",
                  preview: "",
                  answered,
                  total,
                }),
              );
            }
          }),
        );
      }

      controller.enqueue(sseEvent("done", { total, answered }));
      controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}
